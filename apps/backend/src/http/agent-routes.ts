// Coach actions: the user's audit log, confirm / decline / undo, and what trainers see for a member.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { actorFrom } from '../auth/auth.js';
import { requireRole } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { actionView, applyAction, memberActions, myActions, rejectAction, undoAction } from '../ai/agent/actions.js';
import { invokerFor } from '../ai/agent/agent.js';
import type { ToolEnv } from '../ai/agent/types.js';

const ok = <T>(data: T) => ({ success: true, data });

export function registerAgentRoutes(app: FastifyInstance, ctx: AppContext): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  const envFor = async (req: FastifyRequest): Promise<ToolEnv> => ({ ctx, actor: await actorFrom(ctx, req), invoke: invokerFor(app, req) });

  app.get('/api/coach/actions', async (req) => ok(await myActions(ctx, await actorFrom(ctx, req))));
  app.post('/api/coach/actions/:id/apply', async (req) => ok(actionView(await applyAction(await envFor(req), id(req)))));
  app.post('/api/coach/actions/:id/reject', async (req) => ok(actionView(await rejectAction(await envFor(req), id(req)))));
  app.post('/api/coach/actions/:id/undo', async (req) => ok(actionView(await undoAction(await envFor(req), id(req)))));

  app.get('/api/members/:id/coach-actions', async (req) => {
    const actor = await actorFrom(ctx, req);
    requireRole(actor, ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN']);
    return ok(await memberActions(ctx, actor, id(req)));
  });
}
