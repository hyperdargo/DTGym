// Tool registry types for the AI coach agent.
//
// Rule: the coach can do anything the signed-in user could do in the app, and nothing more. Every
// tool runs an EXISTING route through `invoke`, which replays it as that user (same auth header,
// same role checks, gym scoping, zod validation and rate limits). Tools never touch the store.
import type { z } from 'zod';
import type { Actor } from '../../core/access.js';
import type { AppContext } from '../../core/context.js';
import type { HttpCall } from '../../store/ai-types.js';
import type { Role } from '../../store/types.js';

export interface RouteResult {
  readonly status: number;
  readonly ok: boolean;
  readonly data: unknown;
  readonly error: string | null;
}

/** Calls an app route as the signed-in user. */
export type Invoke = (call: HttpCall) => Promise<RouteResult>;

export interface ToolEnv {
  readonly ctx: AppContext;
  readonly actor: Actor;
  readonly invoke: Invoke;
  /** The user's chat message that led to this call (stored with schedule changes for the trainer). */
  readonly message?: string;
}

/** What a write tool will do once confirmed. `data` is stored with the action for apply/undo. */
export interface Prepared {
  readonly summary: string;
  readonly data?: Readonly<Record<string, unknown>>;
  /** The member whose data changes (defaults to the actor). */
  readonly subjectId?: string;
}

export type Effect = 'read' | 'write' | 'destructive';

/** The member's AI-sharing choice a read tool needs before its result may go to the model. */
export type ConsentKey = 'useWorkoutData' | 'useBodyStats';

export interface ToolDef<A = Record<string, unknown>> {
  readonly name: string;
  readonly description: string;
  readonly roles: readonly Role[];
  /** read: runs at once. write: confirm card (or auto-apply if lowRisk and the user opted in). destructive: always confirm. */
  readonly effect: Effect;
  readonly lowRisk?: boolean;
  /** Reads: only when the member (args.memberId, or the user) agreed to share this with the AI. */
  readonly consent?: ConsentKey;
  readonly params: z.ZodType<A>;
  /** Reads: the route to call. Writes: the route that applies the change (given prepare's data). */
  readonly call: (args: A, data: Readonly<Record<string, unknown>>, env: ToolEnv) => HttpCall | Promise<HttpCall>;
  /** Writes: describe the change (and look up anything needed) before the user confirms. */
  readonly prepare?: (args: A, env: ToolEnv) => Promise<Prepared>;
  /** Writes: how to reverse it, from the apply result and prepare's data. Null = can't be undone. */
  readonly undo?: (args: A, result: unknown, data: Readonly<Record<string, unknown>>) => HttpCall | null;
  /** Writes whose prepare already saved a draft (schedule changes): how to drop it when the user declines. */
  readonly release?: (data: Readonly<Record<string, unknown>>) => HttpCall;
  /** Reads: shrink the route's response before it goes to the model. */
  readonly view?: (data: unknown, args: A) => unknown;
}

// Each tool narrows its own args; the registry stores them type-erased.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTool = ToolDef<any>;

export const defineTool = <A>(tool: ToolDef<A>): ToolDef<A> => tool;

/** A tool can't do what was asked; the message goes back to the model (and the user). */
export class ToolError extends Error {}
