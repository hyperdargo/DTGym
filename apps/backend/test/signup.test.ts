import { describe, expect, it } from 'vitest';
import { httpApp } from './helpers.js';

const form = { name: 'New Member', email: 'New@Example.com', password: 'long-enough-pw', acknowledgeNoRecovery: true };

describe('open signup without password recovery', { timeout: 30_000 }, () => {
  it('creates a MEMBER only after the no-recovery acknowledgement, then logs in', async () => {
    const { app } = await httpApp();
    const info = (await app.inject({ method: 'GET', url: '/api/auth/signup-info' })).json().data;
    expect(info).toMatchObject({ enabled: true, recovery: false });

    const noAck = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { ...form, acknowledgeNoRecovery: false } });
    expect(noAck.statusCode).toBe(400);
    const short = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { ...form, password: 'short' } });
    expect(short.statusCode).toBe(400);

    const res = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { ...form, role: 'GYM_ADMIN' } });
    expect(res.statusCode).toBe(200);
    const { token, user } = res.json().data;
    expect(token).toBeTruthy();
    expect(user.role).toBe('MEMBER');
    expect(user.email).toBe('new@example.com');
    expect(JSON.stringify(user)).not.toContain('passwordHash');

    const dup = await app.inject({ method: 'POST', url: '/api/auth/register', payload: form });
    expect(dup.statusCode).toBe(409);
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'new@example.com', password: form.password } });
    expect(login.statusCode).toBe(200);
  });

  it('lets a gym admin reset a member password, but not members or trainers', async () => {
    const { app, member, trainer, admin, auth } = await httpApp();
    const signed = (await app.inject({ method: 'POST', url: '/api/auth/register', payload: form })).json().data;
    const asMember = await app.inject({ method: 'POST', url: `/api/users/${signed.user.id}/password`, headers: await auth(member), payload: { password: 'another-long-pw' } });
    expect(asMember.statusCode).toBe(403);
    const asTrainer = await app.inject({ method: 'POST', url: `/api/users/${member.id}/password`, headers: await auth(trainer), payload: { password: 'another-long-pw' } });
    expect(asTrainer.statusCode).toBe(403);
    const self = await app.inject({ method: 'POST', url: `/api/users/${admin.id}/password`, headers: await auth(admin), payload: { password: 'another-long-pw' } });
    expect(self.statusCode).toBe(403);
    const ok = await app.inject({ method: 'POST', url: `/api/users/${signed.user.id}/password`, headers: await auth(admin), payload: { password: 'another-long-pw' } });
    expect(ok.statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'new@example.com', password: form.password } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'new@example.com', password: 'another-long-pw' } })).statusCode).toBe(200);
  });
});
