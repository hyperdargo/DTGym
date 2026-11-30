// Exercise how-to posters: the generated DTGym poster, a gym's text edits, and an optional uploaded image.
import { z } from 'zod';
import type { Actor } from '../core/access.js';
import { requireRole } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { badRequest, notFound } from '../lib/errors.js';
import type { Exercise } from '../store/types.js';
import type { PosterOverride, PosterTextOverride } from '../store/wellness-types.js';
import { buildPoster, type BuiltPoster } from './catalog.js';

export const POSTER_EDITORS = ['TRAINER', 'GYM_ADMIN', 'SUPER_ADMIN'] as const;
export const MAX_POSTER_IMAGE_BYTES = 5 * 1024 * 1024;

const line = (max: number) => z.string().trim().min(1).max(max);
/** Empty or missing fields fall back to the DTGym text. */
export const posterTextSchema = z.object({
  title: z.string().trim().max(80).optional(),
  setup: z.array(line(200)).max(6).optional(),
  steps: z.array(line(240)).max(8).optional(),
  breathing: z.string().trim().max(240).optional(),
  mistakes: z.array(line(160)).max(4).optional(),
  safety: z.string().trim().max(300).optional(),
}).strict();

export interface PosterView {
  readonly exerciseId: string;
  readonly svg: string;
  readonly alt: string;
  readonly content: BuiltPoster['content'];
  readonly curated: boolean;
  /** The gym's text edits, so editors can prefill a form. */
  readonly overrides: PosterTextOverride;
  /** Set when the gym uploaded its own poster image; clients show it instead of the SVG. */
  readonly image: { readonly url: string; readonly mime: string; readonly updatedAt: string } | null;
}

const overrideId = (gymId: string, exerciseId: string) => `${gymId}:${exerciseId}`;

async function visibleExercise(ctx: AppContext, actor: Actor, exerciseId: string): Promise<Exercise> {
  const exercise = await ctx.store.exercises.get(exerciseId);
  if (!exercise || (exercise.gymId !== null && exercise.gymId !== actor.gymId)) throw notFound('Exercise');
  return exercise;
}

function toView(exercise: Exercise, override: PosterOverride | null): PosterView {
  const overrides = override?.content ?? {};
  const built = buildPoster(exercise, overrides);
  const image = override?.imageKey && override.imageMime
    ? { url: `/api/exercises/${exercise.id}/poster/image`, mime: override.imageMime, updatedAt: override.updatedAt.toISOString() }
    : null;
  return { exerciseId: exercise.id, svg: built.svg, alt: built.alt, content: built.content, curated: built.curated, overrides, image };
}

export async function getPoster(ctx: AppContext, actor: Actor, exerciseId: string): Promise<PosterView> {
  const exercise = await visibleExercise(ctx, actor, exerciseId);
  return toView(exercise, await ctx.store.posterOverrides.get(overrideId(actor.gymId, exercise.id)));
}

async function saveOverride(ctx: AppContext, actor: Actor, exercise: Exercise, patch: Partial<Pick<PosterOverride, 'content' | 'imageKey' | 'imageMime'>>): Promise<PosterOverride | null> {
  const id = overrideId(actor.gymId, exercise.id);
  const current = await ctx.store.posterOverrides.get(id);
  const next: PosterOverride = {
    id, gymId: actor.gymId, exerciseId: exercise.id,
    content: current?.content ?? {}, imageKey: current?.imageKey ?? null, imageMime: current?.imageMime ?? null,
    ...patch,
    updatedBy: actor.id, updatedAt: ctx.now(),
  };
  if (Object.keys(next.content).length === 0 && !next.imageKey) {
    if (current) await ctx.store.posterOverrides.remove(id);
    return null;
  }
  return ctx.store.posterOverrides.upsert(next);
}

/** Drops blank fields so they fall back to the DTGym text. */
function compact(text: z.infer<typeof posterTextSchema>): PosterTextOverride {
  return Object.fromEntries(Object.entries(text).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : Boolean(v)))) as PosterTextOverride;
}

export async function updatePosterText(ctx: AppContext, actor: Actor, exerciseId: string, text: z.infer<typeof posterTextSchema>): Promise<PosterView> {
  requireRole(actor, POSTER_EDITORS);
  const exercise = await visibleExercise(ctx, actor, exerciseId);
  return toView(exercise, await saveOverride(ctx, actor, exercise, { content: compact(text) }));
}

export async function resetPosterText(ctx: AppContext, actor: Actor, exerciseId: string): Promise<PosterView> {
  return updatePosterText(ctx, actor, exerciseId, {});
}

/** Recognises PNG, JPEG and WebP by their first bytes. SVG uploads are refused (they can carry scripts). */
export function sniffImage(data: Buffer): string | null {
  if (data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
  if (data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function uploadPosterImage(ctx: AppContext, actor: Actor, exerciseId: string, data: Buffer): Promise<PosterView> {
  requireRole(actor, POSTER_EDITORS);
  const exercise = await visibleExercise(ctx, actor, exerciseId);
  if (data.length === 0) throw badRequest('Attach an image.');
  if (data.length > MAX_POSTER_IMAGE_BYTES) throw badRequest('The image must be 5 MB or smaller.');
  const mime = sniffImage(data);
  if (!mime) throw badRequest('Use a PNG, JPEG or WebP image.');
  const previous = (await ctx.store.posterOverrides.get(overrideId(actor.gymId, exercise.id)))?.imageKey;
  const key = `posters/${actor.gymId}/${exercise.id}-${ctx.now().getTime()}`;
  await ctx.storage.put(key, data);
  const saved = await saveOverride(ctx, actor, exercise, { imageKey: key, imageMime: mime });
  if (previous && previous !== key) await ctx.storage.remove(previous);
  return toView(exercise, saved);
}

export async function removePosterImage(ctx: AppContext, actor: Actor, exerciseId: string): Promise<PosterView> {
  requireRole(actor, POSTER_EDITORS);
  const exercise = await visibleExercise(ctx, actor, exerciseId);
  const previous = (await ctx.store.posterOverrides.get(overrideId(actor.gymId, exercise.id)))?.imageKey;
  const saved = await saveOverride(ctx, actor, exercise, { imageKey: null, imageMime: null });
  if (previous) await ctx.storage.remove(previous);
  return toView(exercise, saved);
}

export async function posterImage(ctx: AppContext, actor: Actor, exerciseId: string): Promise<{ stream: NodeJS.ReadableStream; mime: string }> {
  const exercise = await visibleExercise(ctx, actor, exerciseId);
  const override = await ctx.store.posterOverrides.get(overrideId(actor.gymId, exercise.id));
  if (!override?.imageKey || !override.imageMime) throw notFound('Poster image');
  return { stream: await ctx.storage.read(override.imageKey), mime: override.imageMime };
}
