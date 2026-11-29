// Platform demo videos: one form video per catalog exercise, so the library is never empty even
// without a YouTube Data API key. IDs were checked via YouTube oEmbed (exist + embeddable) on
// 2026-11-29. Playback is always the official embed; trainers can add or replace videos per gym.
import type { AppContext } from '../core/context.js';
import { newId } from '../lib/crypto.js';

interface Demo { readonly youtubeId: string; readonly title: string; readonly channelTitle: string }

export const EXERCISE_DEMO_VIDEOS: Readonly<Record<string, Demo>> = {
  "Arnold Press": { youtubeId: "ris9tKqMwgU", title: "Stop F*cking Up The Arnold Press (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "Back Extension": { youtubeId: "H8Swl1N-uis", title: "STOP Doing Back Extensions Like This!", channelTitle: "Squat University" },
  "Back Squat": { youtubeId: "gcNh17Ckjgg", title: "How to PROPERLY Squat for Growth (4 Easy Steps)", channelTitle: "Jeremy Ethier" },
  "Barbell Row": { youtubeId: "kBWAon7ItDw", title: "How To PROPERLY Barbell Row For A Bigger Back (Stop Making These Mistakes!)", channelTitle: "Jeremy Ethier" },
  "Bench Press": { youtubeId: "4Y2ZdHCOXok", title: "How to PROPERLY Bench Press for Growth (5 Easy Steps)", channelTitle: "Jeremy Ethier" },
  "Biceps Curl": { youtubeId: "kwG2ipFRgfo", title: "How to Do a Barbell Curl | Arm Workout", channelTitle: "Howcast" },
  "Cable Fly": { youtubeId: "JUDTGZh4rhg", title: "STOP F*cking Up Cable Flys (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "Calf Raise": { youtubeId: "esdQSIxteQg", title: "Do This EVERY Day for Bigger Calves! (ONE MOVE)", channelTitle: "ATHLEAN-X™" },
  "Chest Dip": { youtubeId: "2z8JmcrW-As", title: "The Perfect Dip  - Do it right", channelTitle: "Calisthenicmovement" },
  "Decline Push-up": { youtubeId: "dcV-ATSeryA", title: "STOP doing DECLINE PUSH-UPS like this!", channelTitle: "Max Euceda" },
  "Dumbbell Bench Press": { youtubeId: "SzcSrpVr0GA", title: "Stop Doing Dumbbell Bench Press Like This (I'M BEGGING YOU!)", channelTitle: "ATHLEAN-X™" },
  "Face Pull": { youtubeId: "ljgqer1ZpXg", title: "STOP F*cking Up Face Pulls (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "Front Raise": { youtubeId: "gzDawZwDC6Y", title: "How to Do Front Raises", channelTitle: "LIVESTRONG" },
  "Goblet Squat": { youtubeId: "meJSJEG_sT0", title: "Dumbbell Goblet Squat", channelTitle: "Testosterone Nation" },
  "Hammer Curl": { youtubeId: "BRVDS6HVR9Q", title: "How To Perform HAMMER CURLS | Biceps Exercise Tutorial", channelTitle: "Buff Dudes Workouts" },
  "Hanging Leg Raise": { youtubeId: "Pr1ieGZ5atk", title: "Hanging Leg Raise | HOW-TO", channelTitle: "ATHLEAN-X™" },
  "Hip Thrust": { youtubeId: "xDmFkJxPzeM", title: "How To Build Great Glutes with Perfect Hip Thrust Technique (Fix Mistakes!)", channelTitle: "Jeff Nippard" },
  "Incline Barbell Press": { youtubeId: "jPLdzuHckI8", title: "Incline Barbell Press | Upper Chest | How-To Exercise Tutorial", channelTitle: "Buff Dudes Workouts" },
  "Incline Dumbbell Press": { youtubeId: "QsYre__-aro", title: "STOP Doing Dumbbell Press Like This (5 Mistakes Slowing Your Chest Gains)", channelTitle: "Jeremy Ethier" },
  "Lat Pulldown": { youtubeId: "SALxEARiMkw", title: "How to do Lat Pulldowns (AVOID MISTAKES!)", channelTitle: "ATHLEAN-X™" },
  "Lateral Raise": { youtubeId: "XPPfnSEATJA", title: "How to do a Dumbbell Lateral Raise", channelTitle: "National Academy of Sports Medicine (NASM)" },
  "Leg Curl": { youtubeId: "jobEeklwrrs", title: "9 Leg Curl Mistakes and How to Fix Them", channelTitle: "Renaissance Periodization" },
  "Leg Press": { youtubeId: "B6rGDcfyPto", title: "How To Leg Press For Best Quad Growth | Targeting The Muscle Series", channelTitle: "Renaissance Periodization" },
  "Low-to-High Cable Fly": { youtubeId: "mLgYNdxj-Vw", title: "STOP Doing Chest Flys Like This (5 Mistakes Slowing Your Chest Gains)", channelTitle: "Jeremy Ethier" },
  "Overhead Press": { youtubeId: "QAQ64hK4Xxs", title: "How To Overhead Press For Bigger Shoulders (5 Mistakes You're Probably Making)", channelTitle: "Jeremy Ethier" },
  "Plank": { youtubeId: "A2b2EmIg0dA", title: "How To Plank (Proper Form | Cues | Progressions)", channelTitle: "E3 Rehab" },
  "Pull-up": { youtubeId: "eGo4IYlbE5g", title: "The Perfect Pull Up  - Do it right!", channelTitle: "Calisthenicmovement" },
  "Push-up": { youtubeId: "IODxDxX7oi4", title: "The Perfect Push Up | Do it right!", channelTitle: "Calisthenicmovement" },
  "Rear Delt Fly": { youtubeId: "FqfYvaRgKyM", title: "How to Grow Your Rear Delts FAST (3 Simple Techniques)", channelTitle: "Jeremy Ethier" },
  "Romanian Deadlift": { youtubeId: "_oyxCn2iSjU", title: "HOW TO DO ROMANIAN DEADLIFTS (RDLs): Build Beefy Hamstrings With Perfect Technique", channelTitle: "Jeff Nippard" },
  "Skull Crusher": { youtubeId: "gXbSA9EKUtA", title: "How NOT to Get Big Triceps (SKULLCRUSHERS!!)", channelTitle: "ATHLEAN-X™" },
  "Treadmill Run": { youtubeId: "EZ7OkjYGhdY", title: "You're Using the Treadmill WRONG | Physical Therapist Teaches How To Maximize Your Workout Safely", channelTitle: "Rehab and Revive" },
  "Triceps Pushdown": { youtubeId: "Rc7-euA8FDI", title: "STOP DOING These Tricep Pushdown Mistakes!", channelTitle: "Andrew Kwong (DeltaBolic)" },
  "Walking Lunge": { youtubeId: "Pbmj6xPo-Hw", title: "Walking Lunges Exercise Tutorial | Build Legendary Legs & Cardio", channelTitle: "Buff Dudes Workouts" },};

/**
 * Links each catalog exercise without a video to its demo, once per gym (videos are gym-scoped).
 * Idempotent; never replaces a video a trainer already chose.
 */
export async function ensureExerciseDemoVideos(ctx: AppContext): Promise<number> {
  const gyms = await ctx.store.gyms.find();
  let added = 0;
  for (const exercise of await ctx.store.exercises.find({ gymId: null })) {
    const demo = EXERCISE_DEMO_VIDEOS[exercise.name];
    if (!demo) continue;
    let firstId: string | null = null;
    for (const gym of gyms) {
      const gymVideos = (await ctx.store.videos.find({ gymId: gym.id })).filter((v) => v.exerciseIds.includes(exercise.id));
      if (gymVideos.length > 0) { firstId ??= gymVideos[0]!.id; continue; }
      const existing = await ctx.store.videos.findOne({ gymId: gym.id, youtubeId: demo.youtubeId });
      const video = existing
        ? await ctx.store.videos.update(existing.id, { exerciseIds: [...existing.exerciseIds, exercise.id] })
        : await ctx.store.videos.insert({
            id: newId(), gymId: gym.id, youtubeId: demo.youtubeId, title: demo.title, description: '',
            thumbnailUrl: `https://i.ytimg.com/vi/${demo.youtubeId}/hqdefault.jpg`, channelTitle: demo.channelTitle,
            durationSec: null, embeddable: true, status: 'available', metadataSource: 'oembed', metadataFetchedAt: ctx.now(),
            muscleGroup: exercise.muscleGroup, exerciseIds: [exercise.id], addedBy: 'platform', createdAt: ctx.now(),
          });
      firstId ??= video.id;
      added++;
    }
    if (!exercise.defaultVideoId && firstId) await ctx.store.exercises.update(exercise.id, { defaultVideoId: firstId });
  }
  return added;
}
