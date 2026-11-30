import { describe, expect, it } from 'vitest';
import { exerciseId, httpApp } from './helpers.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

function upload(file: Buffer, mime = 'image/png') {
  const boundary = '----poster';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="poster"\r\nContent-Type: ${mime}\r\n\r\n`),
    file,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { body, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

describe('exercise poster routes', () => {
  it('serves the generated poster with alt text to any signed-in member', async () => {
    const { app, ctx, member, auth } = await httpApp();
    const id = await exerciseId(ctx, 'Bench Press');
    const res = await app.inject({ method: 'GET', url: `/api/exercises/${id}/poster`, headers: await auth(member) });
    expect(res.statusCode).toBe(200);
    const data = res.json().data;
    expect(data.svg).toMatch(/^<svg/);
    expect(data.alt).toMatch(/^How to do Bench Press/);
    expect(data.curated).toBe(true);
    expect(data.image).toBeNull();
    expect(data.content.primary).toContain('mid-chest');
    expect((await app.inject({ method: 'GET', url: `/api/exercises/${id}/poster` })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/exercises/nope/poster', headers: await auth(member) })).statusCode).toBe(404);
  });

  it('lets staff edit and reset the text, but not members', async () => {
    const { app, ctx, member, trainer, auth } = await httpApp();
    const id = await exerciseId(ctx, 'Bench Press');
    const url = `/api/exercises/${id}/poster`;
    const denied = await app.inject({ method: 'PUT', url, headers: await auth(member), payload: { safety: 'x' } });
    expect(denied.statusCode).toBe(403);
    const bad = await app.inject({ method: 'PUT', url, headers: await auth(trainer), payload: { steps: Array(9).fill('a') } });
    expect(bad.statusCode).toBe(400);
    const unknown = await app.inject({ method: 'PUT', url, headers: await auth(trainer), payload: { svg: '<script>' } });
    expect(unknown.statusCode).toBe(400);

    const saved = (await app.inject({ method: 'PUT', url, headers: await auth(trainer), payload: { safety: 'Keep it short today.', steps: [] } })).json().data;
    expect(saved.content.safety).toBe('Keep it short today.');
    expect(saved.overrides).toEqual({ safety: 'Keep it short today.' });
    const seen = (await app.inject({ method: 'GET', url, headers: await auth(member) })).json().data;
    expect(seen.svg).toContain('Keep it short today.');

    const reset = (await app.inject({ method: 'DELETE', url, headers: await auth(trainer) })).json().data;
    expect(reset.overrides).toEqual({});
    expect(await ctx.store.posterOverrides.find()).toHaveLength(0);
  });

  it('accepts a PNG upload from an admin, serves it, replaces and removes it', async () => {
    const { app, ctx, admin, member, auth, clock } = await httpApp();
    const id = await exerciseId(ctx, 'Back Squat');
    const url = `/api/exercises/${id}/poster/image`;
    const form = upload(PNG);
    const memberTry = await app.inject({ method: 'POST', url, headers: { ...(await auth(member)), ...form.headers }, payload: form.body });
    expect(memberTry.statusCode).toBe(403);

    const up = (await app.inject({ method: 'POST', url, headers: { ...(await auth(admin)), ...form.headers }, payload: form.body })).json().data;
    expect(up.image).toMatchObject({ url, mime: 'image/png' });
    const img = await app.inject({ method: 'GET', url, headers: await auth(member) });
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.rawPayload.equals(PNG)).toBe(true);

    const first = (await ctx.store.posterOverrides.find())[0]!.imageKey!;
    clock.now = new Date(clock.now.getTime() + 60_000);
    await app.inject({ method: 'POST', url, headers: { ...(await auth(admin)), ...form.headers }, payload: form.body });
    expect(await ctx.storage.size(first)).toBeNull(); // the replaced file is deleted
    const removed = (await app.inject({ method: 'DELETE', url, headers: await auth(admin) })).json().data;
    expect(removed.image).toBeNull();
    expect((await app.inject({ method: 'GET', url, headers: await auth(member) })).statusCode).toBe(404);
  });

  it('refuses SVG, fake and oversized images', async () => {
    const { app, ctx, admin, auth } = await httpApp();
    const id = await exerciseId(ctx, 'Back Squat');
    const url = `/api/exercises/${id}/poster/image`;
    const headers = await auth(admin);
    const svg = upload(Buffer.from('<svg onload="alert(1)"></svg>'), 'image/png');
    expect((await app.inject({ method: 'POST', url, headers: { ...headers, ...svg.headers }, payload: svg.body })).statusCode).toBe(400);
    const big = upload(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
    expect((await app.inject({ method: 'POST', url, headers: { ...headers, ...big.headers }, payload: big.body })).statusCode).toBe(400);
    expect(await ctx.store.posterOverrides.find()).toHaveLength(0);
  });
});
