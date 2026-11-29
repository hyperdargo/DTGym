// Visual markers for exercises: a muscle-group symbol and five goal ratings (1–5 boxes each).
import type { Exercise, GoalKey } from '../api';

const GROUP_SYMBOL: Record<string, { readonly symbol: string; readonly label: string }> = {
  chest: { symbol: '🏋️', label: 'Chest' },
  back: { symbol: '🚣', label: 'Back' },
  shoulders: { symbol: '🙆', label: 'Shoulders' },
  biceps: { symbol: '💪', label: 'Biceps' },
  triceps: { symbol: '🦾', label: 'Triceps' },
  legs: { symbol: '🦵', label: 'Legs' },
  core: { symbol: '🧘', label: 'Core' },
  cardio: { symbol: '🏃', label: 'Cardio' },
};

export const groupLabel = (group: string) => GROUP_SYMBOL[group]?.label ?? group;

export function GroupIcon({ group, size = 'md' }: { readonly group: string; readonly size?: 'sm' | 'md' | 'lg' }) {
  const g = GROUP_SYMBOL[group] ?? { symbol: '🏅', label: group };
  return <span className={`group-icon ${size} g-${group}`} role="img" aria-label={g.label} title={g.label}>{g.symbol}</span>;
}

export const GOAL_LABELS: readonly { readonly key: GoalKey; readonly label: string }[] = [
  { key: 'strength', label: 'Strength' },
  { key: 'muscle', label: 'Muscle' },
  { key: 'fat_loss', label: 'Fat loss' },
  { key: 'endurance', label: 'Endurance' },
  { key: 'fitness', label: 'Fitness' },
];

function Boxes({ value, small = false }: { readonly value: number; readonly small?: boolean }) {
  return <span className={`boxes${small ? ' sm' : ''}`} aria-hidden="true">{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= value ? 'on' : ''} />)}</span>;
}

/** Five rows (one per goal), each 1–5 filled boxes. */
export function GoalBoxes({ ratings }: { readonly ratings: Exercise['ratings'] }) {
  if (!ratings) return null;
  return (
    <div className="goal-boxes">
      {GOAL_LABELS.map((g) => (
        <div key={g.key} className="goal-row" role="img" aria-label={`${g.label}: ${ratings[g.key]} of 5`}>
          <span className="small">{g.label}</span>
          <Boxes value={ratings[g.key]} />
        </div>
      ))}
    </div>
  );
}

/** Tiny single-goal meter for list rows. */
export function GoalMeter({ value, label }: { readonly value: number; readonly label: string }) {
  return <span role="img" title={`${label}: ${value} of 5`} aria-label={`${label}: ${value} of 5`}><Boxes value={value} small /></span>;
}
