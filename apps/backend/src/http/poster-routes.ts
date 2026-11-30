import type { FastifyInstance } from 'fastify';
import { actorFrom } from '../auth/auth.js';
import type { AppContext } from '../core/context.js';
import { requireRole } from '../core/access.js';
import { badRequest } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { getPoster, POSTER_EDITORS, posterImage, posterTextSchema, removePosterImage, resetPosterText, updatePosterText, uploadPosterImage } from '../posters/poster-service.js';

const ok = <T>(data: T) => ({ success: true, data });
const idOf = (req: { params: unknown }) => (req.params as { id: string }).id;

export function registerPosterRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.get('/api/exercises/:id/poster', async (req) => ok(await getPoster(ctx, await actorFrom(ctx, req), idOf(req))));

  app.put('/api/exercises/:id/poster', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await updatePosterText(ctx, actor, idOf(req), parse(posterTextSchema, req.body)));
  });

  app.delete('/api/exercises/:id/poster', async (req) => ok(await resetPosterText(ctx, await actorFrom(ctx, req), idOf(req))));

  app.get('/api/exercises/:id/poster/image', async (req, reply) => {
    const { stream, mime } = await posterImage(ctx, await actorFrom(ctx, req), idOf(req));
    return reply.header('content-type', mime).header('cache-control', 'private, max-age=300').header('x-content-type-options', 'nosniff').send(stream);
  });

  app.post('/api/exercises/:id/poster/image', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, POSTER_EDITORS); // before reading the upload
    const file = await req.file();
    if (!file) throw badRequest('Attach an image.');
    return ok(await uploadPosterImage(ctx, actor, idOf(req), await file.toBuffer()));
  });

  app.delete('/api/exercises/:id/poster/image', async (req) => ok(await removePosterImage(ctx, await actorFrom(ctx, req), idOf(req))));
}
