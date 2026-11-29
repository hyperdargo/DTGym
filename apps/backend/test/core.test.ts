import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { dayOfWeekIn, minutesIn } from '../src/core/schedule.js';
import { fileStorage } from '../src/lib/storage.js';
import { memoryCollection } from '../src/store/memory.js';
import { exerciseId, httpApp } from './helpers.js';

describe('env', () => {
  it('validates required secrets and production database', () => {
    expect(() => loadEnv({ JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ JWT_SECRET: 'x'.repeat(40), NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
    expect(loadEnv({ JWT_SECRET: 'x'.repeat(40), CORS_ORIGINS: 'a, b' }).CORS_ORIGINS).toEqual(['a', 'b']);
  });
});

describe('schedule helpers', () => {
  it('computes weekday and minutes in the gym timezone', () => {
    const at = new Date('2026-11-30T23:30:00Z'); // Monday UTC, Tuesday in Kathmandu
    expect(dayOfWeekIn(at, 'UTC')).toBe(1);
    expect(dayOfWeekIn(at, 'Asia/Kathmandu')).toBe(2);
    expect(minutesIn(at, 'UTC')).toBe(23 * 60 + 30);
  });
});

describe('stores', () => {
  it('memory collection is copy-on-read and supports upsert/removeWhere', async () => {
    const c = memoryCollection<{ id: string; tag: string; list: string[] }>();
    const row = await c.insert({ id: '1', tag: 'a', list: [] });
    row.list.push('mutated');
    expect((await c.get('1'))?.list).toEqual([]);
    await expect(c.insert({ id: '1', tag: 'b', list: [] })).rejects.toThrow(/Duplicate/);
    await c.upsert({ id: '2', tag: 'a', list: [] });
    expect(await c.removeWhere({ tag: 'a' })).toBe(2);
    await expect(c.update('1', { tag: 'z' })).rejects.toThrow(/not found/);
  });

  it('file storage confines keys to its root', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gym-'));
    const s = fileStorage(dir);
    await s.put('a/b.mp3', Buffer.from('hello'));
    expect(await s.size('a/b.mp3')).toBe(5);
    expect(await s.size('missing')).toBeNull();
    await expect(s.put('../escape', Buffer.from('x'))).rejects.toThrow(/Invalid storage key/);
    await s.remove('a/b.mp3');
    await rm(dir, { recursive: true, force: true });
  });
});

describe('core HTTP API', () => {
  it('logs in with valid credentials and never returns password hashes', async () => {
    const { app } = await httpApp();
    const bad = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'member@demo.gym', password: 'wrong' } });
    expect(bad.statusCode).toBe(401);
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'member@demo.gym', password: 'demo-password-123' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain('passwordHash');
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: `Bearer ${res.json().data.token}` } });
    expect(me.json().data.email).toBe('member@demo.gym');
  });

  it('trainers see only their members; plans are versioned on reassignment', async () => {
    const { app, ctx, trainer, member, admin, auth } = await httpApp();
    const th = await auth(trainer);
    expect((await app.inject({ method: 'GET', url: '/api/members', headers: th })).json().data.map((m: { id: string }) => m.id)).toEqual([member.id]);
    expect((await app.inject({ method: 'GET', url: '/api/members', headers: await auth(member) })).statusCode).toBe(403);
    const bench = await exerciseId(ctx, 'Bench Press');
    const plan = await app.inject({ method: 'POST', url: '/api/plans', headers: th, payload: { memberId: member.id, name: 'New', schedule: [{ dayOfWeek: 1, title: 'Push', focus: 'chest', exercises: [{ exerciseId: bench, sets: 3, reps: 5 }] }] } });
    expect(plan.json().data.version).toBe(2);
    const current = (await app.inject({ method: 'GET', url: `/api/members/${member.id}/plan`, headers: await auth(member) })).json().data;
    expect(current.name).toBe('New');
    const created = await app.inject({ method: 'POST', url: '/api/users', headers: await auth(admin), payload: { email: 'new@demo.gym', password: 'long-enough-pw', name: 'New', role: 'MEMBER' } });
    expect(created.statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/users', headers: await auth(admin), payload: { email: 'new@demo.gym', password: 'long-enough-pw', name: 'New', role: 'MEMBER' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: '/api/trainers', headers: await auth(admin) })).json().data).toHaveLength(1);
    const ex = await app.inject({ method: 'POST', url: '/api/exercises', headers: th, payload: { name: 'Cable Fly', muscleGroup: 'chest' } });
    expect(ex.json().data.gymId).toBe(trainer.gymId);
    expect((await app.inject({ method: 'GET', url: `/api/gyms/${trainer.gymId}`, headers: th })).json().data.name).toBe('Demo Gym');
  });

  it('workout flow resumes open sessions and rejects edits after completion', async () => {
    const { app, ctx, member, auth } = await httpApp();
    const h = await auth(member);
    const a = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers: h, payload: {} })).json().data.session;
    const b = (await app.inject({ method: 'POST', url: '/api/workouts/start', headers: h, payload: {} })).json().data.session;
    expect(b.id).toBe(a.id);
    expect(a.focus).toBe('chest');
    await app.inject({ method: 'POST', url: `/api/workouts/${a.id}/complete`, headers: h, payload: {} });
    const late = await app.inject({ method: 'POST', url: `/api/workouts/${a.id}/sets`, headers: h, payload: { exerciseId: await exerciseId(ctx, 'Bench Press'), weightKg: 1, reps: 1 } });
    expect(late.statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: '/api/workouts/history', headers: h })).json().data).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/api/workouts/today', headers: h })).json().data.dayName).toBe('Monday');
    expect((await app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
  });
});
