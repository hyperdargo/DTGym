import { describe, expect, it } from 'vitest';
import { httpApp } from './helpers.js';

const PW = 'long-enough-pw';
const NEW_PW = 'another-long-pw';

describe('AI coach settings are admin-only', { timeout: 30_000 }, () => {
  it('members see only privacy choices and cannot change AI behaviour', async () => {
    const { app, member, auth } = await httpApp();
    const headers = await auth(member);
    const view = (await app.inject({ method: 'GET', url: '/api/me/ai-settings', headers })).json().data;
    expect(view).toMatchObject({ managedByGym: true });
    expect(view).not.toHaveProperty('motivation');
    expect(view).not.toHaveProperty('aiEnabled');
    for (const payload of [{ aiEnabled: false }, { motivation: { frequency: 'high' } }]) {
      expect((await app.inject({ method: 'PATCH', url: '/api/me/ai-settings', headers, payload })).statusCode).toBe(403);
    }
    const consent = await app.inject({ method: 'PATCH', url: '/api/me/ai-settings', headers, payload: { consent: { useWorkoutData: false } } });
    expect(consent.json().data.consent.useWorkoutData).toBe(false);
  });

  it('gym admins read and change a member’s AI settings; trainers and members cannot', async () => {
    const { app, member, trainer, admin, auth } = await httpApp();
    const url = `/api/admin/members/${member.id}/ai-settings`;
    expect((await app.inject({ method: 'GET', url, headers: await auth(member) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url, headers: await auth(trainer), payload: { aiEnabled: false } })).statusCode).toBe(403);
    const res = await app.inject({ method: 'PATCH', url, headers: await auth(admin), payload: { aiEnabled: false, motivation: { frequency: 'low', notifications: { morning: false } } } });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toMatchObject({ aiEnabled: false, motivation: { frequency: 'low', notifications: { morning: false, preWorkout: true } } });
    expect((await app.inject({ method: 'GET', url, headers: await auth(admin) })).json().data.aiEnabled).toBe(false);
    expect((await app.inject({ method: 'GET', url: `/api/admin/members/${admin.id}/ai-settings`, headers: await auth(admin) })).statusCode).toBe(404);
  });
});

describe('account self-service for every role', { timeout: 60_000 }, () => {
  it('changes name, email and password, requiring the current password', async () => {
    const { app } = await httpApp();
    const reg = (await app.inject({ method: 'POST', url: '/api/auth/register', payload: { name: 'Acc', email: 'acc@example.com', password: PW, acknowledgeNoRecovery: true } })).json().data;
    const headers = { authorization: `Bearer ${reg.token}` };

    const named = await app.inject({ method: 'PATCH', url: '/api/me', headers, payload: { name: '  Alex  ' } });
    expect(named.json().data.name).toBe('Alex');
    expect(JSON.stringify(named.json())).not.toContain('passwordHash');

    expect((await app.inject({ method: 'POST', url: '/api/me/email', headers, payload: { email: 'alex@example.com', currentPassword: 'wrong-password' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/me/email', headers, payload: { email: 'member@demo.gym', currentPassword: PW } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/api/me/email', headers, payload: { email: 'Alex@Example.com', currentPassword: PW } })).json().data.email).toBe('alex@example.com');

    expect((await app.inject({ method: 'POST', url: '/api/me/password', headers, payload: { currentPassword: 'wrong-password', newPassword: NEW_PW } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/me/password', headers, payload: { currentPassword: PW, newPassword: 'short' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/me/password', headers, payload: { currentPassword: PW, newPassword: NEW_PW } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'alex@example.com', password: PW } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'alex@example.com', password: NEW_PW } })).statusCode).toBe(200);
  });

  it('works for admins too', async () => {
    const { app, admin, auth } = await httpApp();
    const res = await app.inject({ method: 'PATCH', url: '/api/me', headers: await auth(admin), payload: { name: 'Head Admin' } });
    expect(res.json().data).toMatchObject({ name: 'Head Admin', role: 'GYM_ADMIN' });
  });
});
