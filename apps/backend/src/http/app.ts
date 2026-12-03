import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import type { AppContext } from '../core/context.js';
import { AppError } from '../lib/errors.js';
import { MAX_TRACK_BYTES } from '../music/audio-files.js';
import { registerAdminAiRoutes } from './admin-ai-routes.js';
import { registerAgentRoutes } from './agent-routes.js';
import { registerAccountRoutes } from './account-routes.js';
import { registerSessionRoutes } from './session-routes.js';
import { registerRoutineRoutes } from './routine-routes.js';
import { registerCoachRoutes } from './coach-routes.js';
import { registerCoreRoutes } from './core-routes.js';
import { registerMediaRoutes } from './media-routes.js';
import { registerMusicRoutes } from './music-routes.js';
import { registerPosterRoutes } from './poster-routes.js';
import { registerWellnessRoutes } from './wellness-routes.js';

export async function buildApp(ctx: AppContext, options: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger
      ? { redact: { paths: ['req.headers.authorization', 'req.query.token', '*.apiKey', '*.password'], censor: '[REDACTED]' } }
      : false,
    bodyLimit: 1024 * 1024,
  });

  await app.register(cors, { origin: ctx.env.CORS_ORIGINS.length ? ctx.env.CORS_ORIGINS : false });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(multipart, { limits: { fileSize: MAX_TRACK_BYTES, files: 1 } });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({ success: false, error: error.message, code: error.code });
    }
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.status(status).send({ success: false, error: (error as Error).message, code: 'request_error' });
    request.log.error({ err: error }, 'Unhandled error');
    return reply.status(500).send({ success: false, error: 'Something went wrong on our side.', code: 'internal' });
  });

  app.get('/api/health', async () => ({ success: true, data: { status: 'ok' } }));
  registerCoreRoutes(app, ctx);
  registerAccountRoutes(app, ctx);
  registerSessionRoutes(app, ctx);
  registerRoutineRoutes(app, ctx);
  registerCoachRoutes(app, ctx);
  registerAdminAiRoutes(app, ctx);
  registerMediaRoutes(app, ctx);
  registerMusicRoutes(app, ctx);
  registerPosterRoutes(app, ctx);
  registerWellnessRoutes(app, ctx);
  registerAgentRoutes(app, ctx);
  return app;
}
