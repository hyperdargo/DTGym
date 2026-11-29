// Platform demo videos: one form video per catalog exercise, so the library is never empty even
// without a YouTube Data API key. IDs were checked via YouTube oEmbed (exist + embeddable) on
// 2026-11-29 (the library additions also by their playableInEmbed flag). Playback is always the official embed; trainers can add or replace videos per gym.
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
  "Walking Lunge": { youtubeId: "Pbmj6xPo-Hw", title: "Walking Lunges Exercise Tutorial | Build Legendary Legs & Cardio", channelTitle: "Buff Dudes Workouts" },
  "Decline Bench Press": { youtubeId: "Pf1nDoqx_1A", title: "Decline Dumbbell Bench Press  - Chest Exercise - Bodybuilding.com", channelTitle: "Bodybuilding.com" },
  "Pec Deck Fly": { youtubeId: "3jYo5cMU3d4", title: "The Chest PEC DEC FLY | Exercise Form Guide", channelTitle: "Max Euceda" },
  "Dumbbell Fly": { youtubeId: "QENKPHhQVi4", title: "How to Properly Do a DUMBBELL FLY | Mind Pump", channelTitle: "Mind Pump TV" },
  "Machine Chest Press": { youtubeId: "VesHgJR14E8", title: "INCLINE CHEST PRESS | Exercise Form Guide", channelTitle: "Max Euceda" },
  "Cable Crossover": { youtubeId: "JUDTGZh4rhg", title: "STOP F*cking Up Cable Flys (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "Landmine Press": { youtubeId: "t9GuiNQo1O4", title: "How To Do The Landmine Shoulder Press", channelTitle: "Ian Nimblett" },
  "Close-Grip Bench Press": { youtubeId: "FiQUzPtS90E", title: "Narrow Grip Bench Press", channelTitle: "Renaissance Periodization" },
  "Dumbbell Shoulder Press": { youtubeId: "0JfYxMRsUCQ", title: "Dumbbell Shoulder Press | Exercise Guide", channelTitle: "Bodybuilding.com" },
  "Cable Lateral Raise": { youtubeId: "BGw_YA3KiHs", title: "Cable Lateral Raise: The ONLY Guide You’ll Ever Need for 3D Shoulders", channelTitle: "Leo Fanner" },
  "Upright Row": { youtubeId: "K0dYqPCaO14", title: "How-To Perform Upright Rows | Dumbbell Exercise Tutorial", channelTitle: "Buff Dudes Workouts" },
  "Machine Shoulder Press": { youtubeId: "WvLMauqrnK8", title: "Machine Shoulder Press", channelTitle: "Renaissance Periodization" },
  "Reverse Pec Deck": { youtubeId: "6cHY60y7QRU", title: "How to Reverse Pec dec", channelTitle: "BEN MIGHTY" },
  "Barbell Shrug": { youtubeId: "zfAHfyTB_Ao", title: "Barbell Shrug Technique For Growth | Targeting The Muscle", channelTitle: "Renaissance Periodization" },
  "Push Press": { youtubeId: "ep30avTSMB0", title: "How to Perform the PUSH PRESS  - Shoulder Exercise Tutorial", channelTitle: "Buff Dudes Workouts" },
  "Deadlift": { youtubeId: "XxWcirHIwVo", title: "How to PROPERLY Deadlift for Growth (5 Easy Steps)", channelTitle: "Jeremy Ethier" },
  "Chin-up": { youtubeId: "e1YSApl-QcM", title: "PERFECT CHIN-UPS | The Only Chin-up Tutorial You'll Ever Need (Full Guide)", channelTitle: "Simonster Strength" },
  "Seated Cable Row": { youtubeId: "vwHG9Jfu4sw", title: "How to do the SEATED CABLE ROW! | 2 Minute Tutorial", channelTitle: "Max Euceda" },
  "One-Arm Dumbbell Row": { youtubeId: "gfUg6qWohTk", title: "STOP F*cking Up Dumbbell Rows (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "T-Bar Row": { youtubeId: "FWJR5Ve8bnQ", title: "How to do the BENT-OVER BARBELL ROW! | 2 Minute Tutorial", channelTitle: "Max Euceda" },
  "Straight-Arm Pulldown": { youtubeId: "G9uNaXGTJ4w", title: "Straight Arm Pulldown", channelTitle: "Renaissance Periodization" },
  "Inverted Row": { youtubeId: "KOaCM1HMwU0", title: "Inverted Row", channelTitle: "Renaissance Periodization" },
  "Rack Pull": { youtubeId: "aAjN8zS7Idg", title: "Rack Pulls | Lower Back | How-To Exercise Tutorial", channelTitle: "Buff Dudes Workouts" },
  "Machine Row": { youtubeId: "vwHG9Jfu4sw", title: "How to do the SEATED CABLE ROW! | 2 Minute Tutorial", channelTitle: "Max Euceda" },
  "Good Morning": { youtubeId: "f23vXjoG2e8", title: "HOW TO DO THE GOOD MORNING EXERCISE: Build Your Glutes, Hamstrings And Squat With Perfect Technique", channelTitle: "Jeff Nippard" },
  "Barbell Curl": { youtubeId: "kwG2ipFRgfo", title: "How to Do a Barbell Curl | Arm Workout", channelTitle: "Howcast" },
  "Preacher Curl": { youtubeId: "Gydpcouclx8", title: "Conquer the EZ-Bar Preacher Curl, Max Out Your Biceps", channelTitle: "Men's Health" },
  "Incline Dumbbell Curl": { youtubeId: "DCe8f6vMe9A", title: "Stop Screwing Up Incline Dumbbell Curls (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "Cable Curl": { youtubeId: "9TGhtatQeag", title: "Biceps Workout Tip You'll NEVER Forget!", channelTitle: "ATHLEAN-X™" },
  "Concentration Curl": { youtubeId: "0AUGkch3tzc", title: "How to Do a Concentration Curl | Arm Workout", channelTitle: "Howcast" },
  "EZ-Bar Curl": { youtubeId: "kwG2ipFRgfo", title: "How to Do a Barbell Curl | Arm Workout", channelTitle: "Howcast" },
  "Overhead Triceps Extension": { youtubeId: "fYqswDVbJDg", title: "HOW TO: Overhead Triceps Extension (BEST EXERCISE FOR HUGE TRICEPS) || PERFECT FORM (POWERBOMB)", channelTitle: "ScottHermanFitness" },
  "Bench Dip": { youtubeId: "jdFzYGmvDyg", title: "Stop Doing Bench Dips Like This!", channelTitle: "ATHLEAN-X™" },
  "Rope Pushdown": { youtubeId: "-xa-6cQaZKY", title: "Rope Pushdown", channelTitle: "Renaissance Periodization" },
  "Diamond Push-up": { youtubeId: "kGhDnFwMY3E", title: "Diamond Push Ups For Beginners | Proper Form & Progression", channelTitle: "Minus The Gym" },
  "Triceps Kickback": { youtubeId: "m9me06UBPKc", title: "How to Perform Dumbbell Triceps Kickback Exercise", channelTitle: "Buff Dudes" },
  "Front Squat": { youtubeId: "v-mQm_droHg", title: "HOW TO FRONT SQUAT: Build Bigger Quads & A Stronger Squat", channelTitle: "Jeff Nippard" },
  "Bulgarian Split Squat": { youtubeId: "hiLF_pF3EJM", title: "Stop F*cking Up Bulgarian Split Squats (PROPER FORM!)", channelTitle: "ATHLEAN-X™" },
  "Leg Extension": { youtubeId: "8-OseuND4Cs", title: "Leg Extension exercise", channelTitle: "Institute of Sports and Spines" },
  "Hack Squat": { youtubeId: "0tn5K9NlCfo", title: "Hack Squat | Exercise Guide", channelTitle: "Bodybuilding.com" },
  "Sumo Deadlift": { youtubeId: "cDlOSfu-zHY", title: "How To Sumo Deadlift (The RIGHT Way) | Jordan Syatt", channelTitle: "Mind Pump TV" },
  "Step-up": { youtubeId: "7AtIjR-QqVA", title: "Dumbbell Step Ups - Leg Exercise - Bodybuilding.com", channelTitle: "Bodybuilding.com" },
  "Glute Bridge": { youtubeId: "SKOMwg1JLrU", title: "How to do a Glute bridge", channelTitle: "National Academy of Sports Medicine (NASM)" },
  "Seated Calf Raise": { youtubeId: "JbyjNymZOt0", title: "How to Do Seated Calf Raises", channelTitle: "LIVESTRONG" },
  "Reverse Lunge": { youtubeId: "Pwsn3HR4L90", title: "Stop Doing Lunges Like This! (SAVE A FRIEND)", channelTitle: "ATHLEAN-X™" },
  "Bodyweight Squat": { youtubeId: "l83R5PblSMA", title: "Leg exercise - How to bodyweight squat", channelTitle: "PureGym" },
  "Hip Abduction Machine": { youtubeId: "OQC8nso2aPE", title: "Hip Abduction Machine (Forward Leaning) | Proper Technique + Form Tips", channelTitle: "Vivian Ngo" },
  "Nordic Hamstring Curl": { youtubeId: "_e9vFU9-tkc", title: "How to Set Up, Perform, & Program Nordic Hamstring Curls (Progressions | Regressions | Alternatives)", channelTitle: "E3 Rehab" },
  "Kettlebell Goblet Squat": { youtubeId: "QilYZ20kVfM", title: "How to Goblet Squat (with Kettlebell)", channelTitle: "Coach Gabe West" },
  "Crunch": { youtubeId: "zkQWXbAP9l0", title: "NEVER DO CRUNCHES LIKE THIS | 10 Most Common Mistakes!", channelTitle: "ATHLEAN-X™" },
  "Cable Crunch": { youtubeId: "3qjoXDTuyOE", title: "Cable Crunch - Abs / Core Exercise - Bodybuilding.com", channelTitle: "Bodybuilding.com" },
  "Russian Twist": { youtubeId: "wkD8rjkodUI", title: "How to Do a Russian Twist | Ab Workout", channelTitle: "Howcast" },
  "Ab Wheel Rollout": { youtubeId: "A3uK5TPzHq8", title: "Never Do Ab Wheel Rollouts Like This!", channelTitle: "ATHLEAN-X™" },
  "Side Plank": { youtubeId: "NXr4Fw8q60o", title: "How to Do a Side Plank | Ab Workout", channelTitle: "Howcast" },
  "Bicycle Crunch": { youtubeId: "Iwyvozckjak", title: "How to Do a Bicycle Crunch | Boot Camp Workout", channelTitle: "Howcast" },
  "Dead Bug": { youtubeId: "bxn9FBrt4-A", title: "How to do a Dead Bug | Proper Form & Technique | NASM", channelTitle: "National Academy of Sports Medicine (NASM)" },
  "Mountain Climber": { youtubeId: "ixxk9Qfn61o", title: "How To Perform Mountain Climbers - Exercise Tutorial", channelTitle: "Buff Dudes" },
  "Pallof Press": { youtubeId: "_2xWmYNnFS8", title: "How to Do the Pallof Press (Perfect Form for a Stronger Core)", channelTitle: "Colossus Fitness" },
  "Leg Raise": { youtubeId: "l4kQd9eWclE", title: "How to Do a Leg Raise | Ab Workout", channelTitle: "Howcast" },
  "Rowing Machine": { youtubeId: "ZN0J6qKCIrI", title: "The Official 2026 Rowing Form Checklist (PERFECT STROKE!)", channelTitle: "Training Tall" },
  "Stationary Bike": { youtubeId: "rEqRmKAQ5xM", title: "20 min Stationary Bike Workout for Beginners", channelTitle: "Kaleigh Cohen Cycling" },
  "Elliptical Trainer": { youtubeId: "IIpc0o7VOy4", title: "Here’s How To Use The Elliptical Machine Properly💪🏽", channelTitle: "Korin Sutton " },
  "Stair Climber": { youtubeId: "Zn1O9LcKW9E", title: "Planet Fitness Stairmaster (STAIR CLIMBER TUTORIAL!)", channelTitle: "KevTheTrainer" },
  "Jump Rope": { youtubeId: "hp6dbihCuuQ", title: "How To Jump Rope For Beginners | in Hindi", channelTitle: "Vikas Choudhary" },
  "Burpee": { youtubeId: "G2hv_NYhM-A", title: "How To Do Burpees With Proper Form", channelTitle: "BuiltLean®" },
  "Kettlebell Swing": { youtubeId: "LBhaLLc153A", title: "The Kettlebell Swing Technique Everyone Gets WRONG!", channelTitle: "Squat University" },
  "Battle Ropes": { youtubeId: "pQb2xIGioyQ", title: "Battle Ropes for Beginners (Use Battling Ropes like a Pro!)", channelTitle: "Criticalbench" },
  "Box Jump": { youtubeId: "kNIInK_Le8I", title: "How to Do Beginner Box Jump Exercises", channelTitle: "National Academy of Sports Medicine (NASM)" },
  "Jumping Jack": { youtubeId: "yg3KQQn3QWg", title: "Jumping Jacks", channelTitle: "Girls Gone Strong | Women's Health & Fitness" },
  "Farmer's Walk": { youtubeId: "NH7Xv-7NQNQ", title: "How To Perform Farmer Walks Exercise Tutorial", channelTitle: "Buff Dudes Workouts" },
  "Sled Push": { youtubeId: "9XRRXaUpnLk", title: "How To Do The Sled Push The RIGHT Way! (AVOID MISTAKES!)", channelTitle: "Mind Pump TV" },
  "Thruster": { youtubeId: "Zvt5-mugUco", title: "How To Do Barbell Thrusters | Exercise Guide", channelTitle: "Bodybuilding.com" },
  "Clean and Press": { youtubeId: "9lSjbxkjCqU", title: "How to Do a Power Clean & Press", channelTitle: "LIVESTRONG" },
  "Wall Ball": { youtubeId: "fq9mM5iw8OE", title: "Top Tips For Executing The Wall Balls For Hyrox", channelTitle: "Jade Skillen - Athlete Performance Coach" },
  "Cat-Cow Stretch": { youtubeId: "LIVJZZyZ2qM", title: "Cat - Cow Stretch", channelTitle: "Dr. Dawn" },
  "World's Greatest Stretch": { youtubeId: "-CiWQ2IvY34", title: "The World's Greatest Stretch (Mobility Exercise) by Squat University", channelTitle: "Squat University" },
};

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
