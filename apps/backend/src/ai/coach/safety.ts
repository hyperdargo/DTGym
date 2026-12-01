// Guardrails applied to every coach output and input.

const PAIN_PATTERN = /\b(pain|painful|hurts?|hurting|injur(y|ies|ed)|sprain(ed)?|strain(ed)?|torn|tear|swollen|swelling|numb(ness)?|tingling|dizzy|chest pain|can'?t breathe|pulled (a )?muscle|sharp)\b/i;

export const detectsPainOrInjury = (text: string): boolean => PAIN_PATTERN.test(text);

// Crash-diet or disordered-eating requests: the coach never helps with these, it refers instead.
const EXTREME_DIET_PATTERN = /\b(starv\w*|skip(ping)? (all )?(my )?meals?|stop eating|crash diet|purg(e|ing)|laxatives?|(under|below|only) \d{3} ?(k?cal|calories)|\d{3} calories? a day|lose \d{2,} ?(kg|kgs|kilos?|lbs?|pounds) (in|within) (a|one|1|2|two|3|three) (days?|weeks?|month))\b/i;

export const detectsExtremeDiet = (text: string): boolean => EXTREME_DIET_PATTERN.test(text);

export const DIET_REFERRAL =
  "I can't help with very low-calorie, skipped-meal or rapid weight-loss plans. They can harm your health and your training. " +
  'For a safe nutrition plan, please talk to a doctor or a registered dietitian. ' +
  "I'm happy to help with your workouts in the meantime. If you're struggling with eating or body image, reaching out to someone you trust or a health professional is a strong step.";

export const HEALTHCARE_REFERRAL =
  "I'm sorry you're dealing with that. I can't advise training through pain or an injury. " +
  'Please stop the exercise that causes it and check in with a doctor or physiotherapist before continuing. ' +
  "Let your trainer know too, so they can adjust your plan once you've been cleared. " +
  'If the pain is severe, sudden, or in your chest, seek medical help right away.';

// Words/phrases that guilt, shame or pressure. Motivation must never contain them.
const UNSAFE_MOTIVATION = [
  /\blazy\b/i, /\bpathetic\b/i, /\bshame(ful)?\b/i, /\bguilt(y)?\b/i, /\bdisappoint(ed|ing)?\b/i,
  /\bweak(ling)?\b/i, /\bno excuses\b/i, /\bfat\b/i, /\bfailure\b/i, /\bgive up\b/i,
  /\bpush through (the )?pain\b/i, /\bno pain,? no gain\b/i, /\bpunish/i, /\bworthless\b/i,
  /\byou should (feel|be) (bad|ashamed)\b/i, /\bskip(ping)? meals?\b/i, /\bstarv/i,
];

export function isSafeMotivation(text: string): boolean {
  return text.trim().length > 0 && text.length <= 600 && !UNSAFE_MOTIVATION.some((p) => p.test(text));
}

export const SAFETY_SYSTEM_RULES = [
  'You are a supportive, evidence-informed fitness coach inside a gym app.',
  'Never shame, guilt, insult or pressure the member. Be warm, specific and brief.',
  'Never recommend training through pain or injury; refer them to a healthcare professional instead.',
  'Never give medical diagnoses, extreme diets, calorie or weight-loss targets, or advice to skip meals. Body stats, if given, are only for tuning training; refer nutrition and weight questions to a doctor or registered dietitian.',
  'Never claim a change is saved unless the app confirmed it. The trainer\'s plan itself only changes through the trainer; the member\'s own dated changes (rest days, shifts, swaps) are applied by the app after they approve.',
  'Only use the data provided. If data is missing, say so instead of guessing.',
  'When you estimate (e.g. one-rep max, future progress) label it clearly as an estimate.',
].join(' ');
