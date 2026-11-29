// The platform exercise library: every exercise has a kind, the muscle parts it trains, and a
// 1–5 rating for each training goal (strength, muscle, fat loss, endurance, general fitness).
// Ratings are coaching heuristics (compound lifts suit strength, high-rep and full-body moves
// suit fat loss), shown to members as guidance, not as measured data.
import type { Exercise } from '../store/types.js';

export type ExerciseKind = 'compound' | 'isolation' | 'bodyweight' | 'cardio' | 'conditioning' | 'mobility';
export const GOAL_KEYS = ['strength', 'muscle', 'fat_loss', 'endurance', 'fitness'] as const;
export type GoalKey = (typeof GOAL_KEYS)[number];
export type GoalRatings = Readonly<Record<GoalKey, number>>;

interface LibraryEntry {
  readonly name: string;
  readonly muscleGroup: string;
  readonly equipment: string;
  readonly kind: ExerciseKind;
  readonly parts: readonly string[];
  /** Five digits: strength, muscle, fat loss, endurance, fitness. */
  readonly scores: string;
  readonly instructions: string;
}

// [name, group, equipment, kind, parts, scores, instructions]
type Row = readonly [string, string, string, ExerciseKind, string, string, string];

const ROWS: readonly Row[] = [
  // Chest
  ['Bench Press', 'chest', 'barbell', 'compound', 'mid-chest', '54323', ''],
  ['Dumbbell Bench Press', 'chest', 'dumbbell', 'compound', 'mid-chest', '45323', ''],
  ['Push-up', 'chest', 'bodyweight', 'bodyweight', 'mid-chest', '23445', ''],
  ['Incline Dumbbell Press', 'chest', 'dumbbell', 'compound', 'upper-chest', '45323', ''],
  ['Incline Barbell Press', 'chest', 'barbell', 'compound', 'upper-chest', '54323', ''],
  ['Low-to-High Cable Fly', 'chest', 'cable', 'isolation', 'upper-chest', '14222', ''],
  ['Cable Fly', 'chest', 'cable', 'isolation', 'mid-chest', '14222', ''],
  ['Chest Dip', 'chest', 'bodyweight', 'bodyweight', 'lower-chest', '44334', ''],
  ['Decline Push-up', 'chest', 'bodyweight', 'bodyweight', 'upper-chest', '23444', ''],
  ['Decline Bench Press', 'chest', 'barbell', 'compound', 'lower-chest', '44222', 'Feet locked in, lower the bar to the lower chest, press up over the chest.'],
  ['Pec Deck Fly', 'chest', 'machine', 'isolation', 'mid-chest', '14222', 'Elbows slightly bent, bring the pads together in front of the chest, slow return.'],
  ['Dumbbell Fly', 'chest', 'dumbbell', 'isolation', 'mid-chest', '24222', 'Soft elbows, open wide to a chest stretch, hug back to the top.'],
  ['Machine Chest Press', 'chest', 'machine', 'compound', 'mid-chest', '34323', 'Handles at mid-chest, press forward without locking hard, control back.'],
  ['Cable Crossover', 'chest', 'cable', 'isolation', 'lower-chest', '14232', 'Handles high, step forward, sweep down and together, squeeze.'],
  ['Landmine Press', 'chest', 'barbell', 'compound', 'upper-chest', '33323', 'Hold the bar end at the shoulder, press up and forward in an arc.'],
  ['Close-Grip Bench Press', 'triceps', 'barbell', 'compound', 'triceps', '44222', 'Hands shoulder-width, elbows tucked, bar to lower chest, press.'],
  // Shoulders
  ['Overhead Press', 'shoulders', 'barbell', 'compound', 'front-delts', '54323', ''],
  ['Front Raise', 'shoulders', 'dumbbell', 'isolation', 'front-delts', '13222', ''],
  ['Arnold Press', 'shoulders', 'dumbbell', 'compound', 'front-delts,side-delts', '34323', ''],
  ['Lateral Raise', 'shoulders', 'dumbbell', 'isolation', 'side-delts', '14222', ''],
  ['Rear Delt Fly', 'shoulders', 'dumbbell', 'isolation', 'rear-delts', '13222', ''],
  ['Face Pull', 'shoulders', 'cable', 'isolation', 'rear-delts,upper-back', '23233', ''],
  ['Dumbbell Shoulder Press', 'shoulders', 'dumbbell', 'compound', 'front-delts', '44323', 'Seated or standing, dumbbells at the ears, press up and slightly in.'],
  ['Cable Lateral Raise', 'shoulders', 'cable', 'isolation', 'side-delts', '14222', 'Cable from the side, raise to shoulder height with a soft elbow.'],
  ['Upright Row', 'shoulders', 'barbell', 'compound', 'side-delts', '23222', 'Wide grip, pull to lower chest leading with the elbows, stop if shoulders pinch.'],
  ['Machine Shoulder Press', 'shoulders', 'machine', 'compound', 'front-delts', '34222', 'Back against the pad, press overhead, control the return.'],
  ['Reverse Pec Deck', 'shoulders', 'machine', 'isolation', 'rear-delts', '13222', 'Face the pad, arms wide, sweep back squeezing the rear shoulders.'],
  ['Barbell Shrug', 'shoulders', 'barbell', 'isolation', 'upper-back', '33222', 'Stand tall, lift the shoulders straight up to the ears, pause, lower.'],
  ['Push Press', 'shoulders', 'barbell', 'compound', 'front-delts', '53434', 'Small knee dip, drive with the legs, press the bar overhead.'],
  // Back
  ['Barbell Row', 'back', 'barbell', 'compound', 'upper-back', '54323', ''],
  ['Lat Pulldown', 'back', 'cable', 'compound', 'lats', '34323', ''],
  ['Pull-up', 'back', 'bodyweight', 'bodyweight', 'lats', '44334', ''],
  ['Back Extension', 'back', 'machine', 'isolation', 'lower-back', '23233', ''],
  ['Deadlift', 'back', 'barbell', 'compound', 'lower-back,hamstrings', '54333', 'Bar over mid-foot, flat back, push the floor away, stand tall, lower with control.'],
  ['Chin-up', 'back', 'bodyweight', 'bodyweight', 'lats,biceps', '44334', 'Palms facing you, full hang, pull the chin over the bar.'],
  ['Seated Cable Row', 'back', 'cable', 'compound', 'upper-back', '34323', 'Sit tall, pull the handle to the stomach, squeeze the shoulder blades.'],
  ['One-Arm Dumbbell Row', 'back', 'dumbbell', 'compound', 'lats', '44323', 'Hand and knee on a bench, row the dumbbell to the hip, flat back.'],
  ['T-Bar Row', 'back', 'barbell', 'compound', 'upper-back', '44323', 'Hinge over, flat back, row the handle to the chest.'],
  ['Straight-Arm Pulldown', 'back', 'cable', 'isolation', 'lats', '13222', 'Arms long, sweep the bar down to the thighs using the lats.'],
  ['Inverted Row', 'back', 'bodyweight', 'bodyweight', 'upper-back', '23344', 'Under a low bar, body straight, pull the chest to the bar.'],
  ['Rack Pull', 'back', 'barbell', 'compound', 'lower-back,upper-back', '53222', 'Bar on pins at knee height, flat back, stand up tall.'],
  ['Machine Row', 'back', 'machine', 'compound', 'upper-back', '34222', 'Chest on the pad, row the handles back, squeeze, control forward.'],
  ['Good Morning', 'back', 'barbell', 'compound', 'lower-back,hamstrings', '33222', 'Bar on upper back, soft knees, hinge forward with a flat back, stand up.'],
  // Biceps
  ['Biceps Curl', 'biceps', 'dumbbell', 'isolation', 'biceps', '24222', ''],
  ['Hammer Curl', 'biceps', 'dumbbell', 'isolation', 'biceps', '24222', ''],
  ['Barbell Curl', 'biceps', 'barbell', 'isolation', 'biceps', '34222', 'Elbows by your sides, curl without swinging, lower slowly.'],
  ['Preacher Curl', 'biceps', 'machine', 'isolation', 'biceps', '24222', 'Arms on the pad, curl up, lower to almost straight.'],
  ['Incline Dumbbell Curl', 'biceps', 'dumbbell', 'isolation', 'biceps', '14222', 'Lie back on an incline, arms hang, curl without moving the elbows.'],
  ['Cable Curl', 'biceps', 'cable', 'isolation', 'biceps', '14222', 'Stand tall, elbows fixed, curl the bar to the shoulders.'],
  ['Concentration Curl', 'biceps', 'dumbbell', 'isolation', 'biceps', '14212', 'Seated, elbow against the inner thigh, curl slowly.'],
  ['EZ-Bar Curl', 'biceps', 'barbell', 'isolation', 'biceps', '34222', 'Grip the angled bar, curl with still elbows, control down.'],
  // Triceps
  ['Triceps Pushdown', 'triceps', 'cable', 'isolation', 'triceps', '24222', ''],
  ['Skull Crusher', 'triceps', 'barbell', 'isolation', 'triceps', '34222', ''],
  ['Overhead Triceps Extension', 'triceps', 'dumbbell', 'isolation', 'triceps', '24222', 'Dumbbell overhead in both hands, lower behind the head, extend.'],
  ['Bench Dip', 'triceps', 'bodyweight', 'bodyweight', 'triceps', '23334', 'Hands on a bench behind you, lower until elbows reach 90°, press up.'],
  ['Rope Pushdown', 'triceps', 'cable', 'isolation', 'triceps', '14222', 'Elbows pinned, push down and pull the rope ends apart at the bottom.'],
  ['Diamond Push-up', 'triceps', 'bodyweight', 'bodyweight', 'triceps', '23344', 'Hands together under the chest, elbows close, lower and press.'],
  ['Triceps Kickback', 'triceps', 'dumbbell', 'isolation', 'triceps', '13212', 'Hinge forward, upper arm still, extend the dumbbell back.'],
  // Legs
  ['Back Squat', 'legs', 'barbell', 'compound', 'quads', '55433', ''],
  ['Goblet Squat', 'legs', 'dumbbell', 'compound', 'quads', '33444', ''],
  ['Leg Press', 'legs', 'machine', 'compound', 'quads', '44322', ''],
  ['Walking Lunge', 'legs', 'dumbbell', 'compound', 'quads,glutes', '34444', ''],
  ['Romanian Deadlift', 'legs', 'barbell', 'compound', 'hamstrings', '44323', ''],
  ['Leg Curl', 'legs', 'machine', 'isolation', 'hamstrings', '24222', ''],
  ['Hip Thrust', 'legs', 'barbell', 'compound', 'glutes', '44323', ''],
  ['Calf Raise', 'legs', 'machine', 'isolation', 'calves', '23232', ''],
  ['Front Squat', 'legs', 'barbell', 'compound', 'quads', '54333', 'Bar on the front of the shoulders, elbows high, squat upright.'],
  ['Bulgarian Split Squat', 'legs', 'dumbbell', 'compound', 'quads,glutes', '44434', 'Back foot on a bench, lower the back knee, drive up through the front foot.'],
  ['Leg Extension', 'legs', 'machine', 'isolation', 'quads', '14222', 'Extend the knees fully, pause, lower slowly.'],
  ['Hack Squat', 'legs', 'machine', 'compound', 'quads', '44322', 'Back on the pad, feet mid-platform, squat deep with control.'],
  ['Sumo Deadlift', 'legs', 'barbell', 'compound', 'glutes,hamstrings', '54323', 'Wide stance, hands inside the knees, chest up, push the floor apart.'],
  ['Step-up', 'legs', 'dumbbell', 'compound', 'quads,glutes', '23444', 'Whole foot on the box, drive up through the heel, step down slowly.'],
  ['Glute Bridge', 'legs', 'bodyweight', 'bodyweight', 'glutes', '23334', 'Lie on your back, feet flat, drive the hips up and squeeze.'],
  ['Seated Calf Raise', 'legs', 'machine', 'isolation', 'calves', '13222', 'Knees under the pad, lower the heels fully, rise high.'],
  ['Reverse Lunge', 'legs', 'dumbbell', 'compound', 'quads,glutes', '33444', 'Step back, lower the back knee, push through the front heel to stand.'],
  ['Bodyweight Squat', 'legs', 'bodyweight', 'bodyweight', 'quads', '12445', 'Feet shoulder-width, sit back and down, stand tall.'],
  ['Hip Abduction Machine', 'legs', 'machine', 'isolation', 'glutes', '13222', 'Sit tall, push the pads apart, slow return.'],
  ['Nordic Hamstring Curl', 'legs', 'bodyweight', 'bodyweight', 'hamstrings', '44222', 'Ankles anchored, lower your body forward as slowly as you can.'],
  ['Kettlebell Goblet Squat', 'legs', 'kettlebell', 'compound', 'quads', '23444', 'Bell at the chest, elbows inside the knees, squat upright.'],
  // Core
  ['Plank', 'core', 'bodyweight', 'bodyweight', 'abs', '12343', ''],
  ['Hanging Leg Raise', 'core', 'bodyweight', 'bodyweight', 'abs', '33333', ''],
  ['Crunch', 'core', 'bodyweight', 'isolation', 'abs', '12333', 'Lower back down, curl the ribs toward the hips, exhale at the top.'],
  ['Cable Crunch', 'core', 'cable', 'isolation', 'abs', '23222', 'Kneel holding the rope at the head, curl the chest to the knees.'],
  ['Russian Twist', 'core', 'bodyweight', 'bodyweight', 'abs', '12344', 'Lean back slightly, rotate side to side with control.'],
  ['Ab Wheel Rollout', 'core', 'other', 'bodyweight', 'abs', '33333', 'Brace hard, roll forward only as far as your back stays flat.'],
  ['Side Plank', 'core', 'bodyweight', 'bodyweight', 'abs', '12343', 'Elbow under the shoulder, body straight, hold the hips high.'],
  ['Bicycle Crunch', 'core', 'bodyweight', 'bodyweight', 'abs', '12444', 'Elbow toward the opposite knee, slow and controlled.'],
  ['Dead Bug', 'core', 'bodyweight', 'mobility', 'abs', '11334', 'Back flat, extend the opposite arm and leg, keep the ribs down.'],
  ['Mountain Climber', 'core', 'bodyweight', 'conditioning', 'abs,cardio', '12554', 'Plank position, drive the knees to the chest quickly, hips level.'],
  ['Pallof Press', 'core', 'cable', 'isolation', 'abs', '22234', 'Stand side-on to the cable, press the handle forward and resist the twist.'],
  ['Leg Raise', 'core', 'bodyweight', 'bodyweight', 'abs', '12333', 'Lie flat, lower back pressed down, raise and lower the legs slowly.'],
  // Cardio and full-body conditioning
  ['Treadmill Run', 'cardio', 'machine', 'cardio', 'cardio', '11554', ''],
  ['Rowing Machine', 'cardio', 'machine', 'cardio', 'cardio,upper-back', '22555', 'Legs, then lean back, then arms; return in reverse order.'],
  ['Stationary Bike', 'cardio', 'machine', 'cardio', 'cardio,quads', '11554', 'Seat at hip height, steady cadence, adjust resistance for intervals.'],
  ['Elliptical Trainer', 'cardio', 'machine', 'cardio', 'cardio', '11444', 'Upright posture, push and pull the handles, smooth stride.'],
  ['Stair Climber', 'cardio', 'machine', 'cardio', 'cardio,glutes', '12554', 'Stand tall, light grip on the rails, full steps.'],
  ['Jump Rope', 'cardio', 'other', 'conditioning', 'cardio,calves', '11555', 'Small jumps on the balls of the feet, turn the rope with the wrists.'],
  ['Burpee', 'cardio', 'bodyweight', 'conditioning', 'cardio', '22555', 'Squat, kick back to a plank, chest down, jump the feet in and jump up.'],
  ['Kettlebell Swing', 'cardio', 'kettlebell', 'conditioning', 'glutes,hamstrings,cardio', '33545', 'Hinge, hike the bell back, snap the hips forward to chest height.'],
  ['Battle Ropes', 'cardio', 'other', 'conditioning', 'cardio,front-delts', '12554', 'Athletic stance, fast alternating waves from the shoulders.'],
  ['Box Jump', 'cardio', 'other', 'conditioning', 'quads,cardio', '32444', 'Swing the arms, jump onto the box, land soft, step down.'],
  ['Jumping Jack', 'cardio', 'bodyweight', 'conditioning', 'cardio', '11444', 'Jump the feet wide while raising the arms, return, keep a rhythm.'],
  ["Farmer's Walk", 'cardio', 'dumbbell', 'conditioning', 'upper-back,abs', '43445', 'Heavy weights at your sides, stand tall, walk with short quick steps.'],
  ['Sled Push', 'cardio', 'other', 'conditioning', 'quads,cardio', '43554', 'Arms locked, lean in, drive the sled with powerful steps.'],
  ['Thruster', 'cardio', 'barbell', 'conditioning', 'quads,front-delts', '43545', 'Front squat, then drive up and press the bar overhead in one move.'],
  ['Clean and Press', 'cardio', 'barbell', 'compound', 'upper-back,front-delts', '53444', 'Pull the bar from the floor to the shoulders, then press overhead.'],
  ['Wall Ball', 'cardio', 'other', 'conditioning', 'quads,front-delts', '22545', 'Squat with the ball at the chest, stand and throw it to the target.'],
  // Mobility
  ['Cat-Cow Stretch', 'core', 'bodyweight', 'mobility', 'lower-back', '11123', 'On hands and knees, round then arch the spine slowly with the breath.'],
  ["World's Greatest Stretch", 'legs', 'bodyweight', 'mobility', 'glutes', '11124', 'Lunge, elbow to the instep, rotate the arm to the ceiling, switch sides.'],
];

const toEntry = ([name, muscleGroup, equipment, kind, parts, scores, instructions]: Row): LibraryEntry =>
  ({ name, muscleGroup, equipment, kind, parts: parts.split(','), scores, instructions });

export const EXERCISE_LIBRARY: readonly LibraryEntry[] = ROWS.map(toEntry);
const BY_NAME = new Map(EXERCISE_LIBRARY.map((e) => [e.name.toLowerCase(), e] as const));

/** Library exercises not in the original seed/catalog (those carry no instructions here). */
export const LIBRARY_ADDITIONS: readonly Omit<Exercise, 'id'>[] = EXERCISE_LIBRARY.filter((e) => e.instructions).map((e) => ({
  gymId: null, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment, instructions: e.instructions, defaultVideoId: null,
}));

const parseScores = (s: string): GoalRatings => ({
  strength: Number(s[0]), muscle: Number(s[1]), fat_loss: Number(s[2]), endurance: Number(s[3]), fitness: Number(s[4]),
});

/** Ratings for exercises a gym added themselves, from equipment and muscle group. */
function guessRatings(e: Pick<Exercise, 'muscleGroup' | 'equipment'>): GoalRatings {
  if (e.muscleGroup === 'cardio') return parseScores('11554');
  if (e.equipment === 'bodyweight') return parseScores('23344');
  if (e.equipment === 'barbell') return parseScores('44323');
  if (e.muscleGroup === 'biceps' || e.muscleGroup === 'triceps') return parseScores('24222');
  return parseScores('34322');
}

function guessKind(e: Pick<Exercise, 'muscleGroup' | 'equipment'>): ExerciseKind {
  if (e.muscleGroup === 'cardio') return 'cardio';
  if (e.equipment === 'bodyweight') return 'bodyweight';
  return e.muscleGroup === 'biceps' || e.muscleGroup === 'triceps' ? 'isolation' : 'compound';
}

export interface ExerciseInfo {
  readonly kind: ExerciseKind;
  readonly ratings: GoalRatings;
  readonly parts: readonly string[];
}

export function exerciseInfo(e: Pick<Exercise, 'name' | 'muscleGroup' | 'equipment'>): ExerciseInfo {
  const entry = BY_NAME.get(e.name.toLowerCase());
  if (entry) return { kind: entry.kind, ratings: parseScores(entry.scores), parts: entry.parts };
  return { kind: guessKind(e), ratings: guessRatings(e), parts: [] };
}

/** Exercise record plus its library info, as the API returns it. */
export const withInfo = <T extends Pick<Exercise, 'name' | 'muscleGroup' | 'equipment'>>(e: T) => ({ ...e, ...exerciseInfo(e) });
