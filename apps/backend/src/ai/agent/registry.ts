// All coach tools, and the ones a given role may use.
//
// Deliberately NOT exposed (hard limits): payments or billing, other members' data beyond what a
// trainer's own routes allow, email/password/credential changes, creating accounts, AI provider and
// gym AI admin settings, blocking a member's AI access. Usage limits still apply to every request.
import { z } from 'zod';
import type { Role } from '../../store/types.js';
import type { AnyTool } from './types.js';
import { MEMBER_TOOLS } from './tools-member.js';
import { STAFF_TOOLS } from './tools-staff.js';

export const ALL_TOOLS: readonly AnyTool[] = [...MEMBER_TOOLS, ...STAFF_TOOLS];

const BY_NAME = new Map(ALL_TOOLS.map((t) => [t.name, t] as const));

export const toolByName = (name: string): AnyTool | undefined => BY_NAME.get(name);

export const toolsFor = (role: Role): AnyTool[] => ALL_TOOLS.filter((t) => t.roles.includes(role));

/** OpenAI "tools" entries for the model. */
export function toolSpecs(tools: readonly AnyTool[]) {
  return tools.map((t) => {
    const { $schema: _s, ...parameters } = z.toJSONSchema(t.params, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
    const note = t.effect === 'read' ? '' : t.effect === 'destructive' ? ' (Needs the user to confirm; cannot always be undone.)' : ' (The user confirms with Apply or "yes".)';
    return { type: 'function' as const, function: { name: t.name, description: `${t.description}${note}`, parameters } };
  });
}
