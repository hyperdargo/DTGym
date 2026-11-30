// DTGym badges on the Progress page: rank from points, the badge closest to done, then each tier.
import type { Achievements, AchievementTier } from '../api';

export const TIERS: readonly { key: AchievementTier; label: string; points: number }[] = [
  { key: 'spark', label: 'Spark', points: 1 },
  { key: 'forge', label: 'Forge', points: 2 },
  { key: 'steel', label: 'Steel', points: 4 },
  { key: 'titan', label: 'Titan', points: 8 },
];

/** Line icons, 24px grid, drawn with the current text color. */
const ICONS: Record<string, string> = {
  visit: 'M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17M2 21h20M15 8h3a1 1 0 0 1 1 1v12M11 12v1',
  log: 'M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15ZM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6M9 10.5h4',
  scale: 'M4 7h16l-2 13H6L4 7ZM9 7a3 3 0 0 1 6 0M12 12l2-2',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z',
  record: 'M3 17l6-6 4 4 7-8M15 7h5v5',
  plan: 'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6ZM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  count: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3',
  streak: 'M12 21c3.9 0 7-2.8 7-6.6 0-3.1-2-5.7-3.6-7.4-.3 2-1.3 3.3-2.6 4C13 7.4 11.3 4.6 9 3c.2 3-1.5 5-3 6.8C5 11 5 12.4 5 14.4 5 18.2 8.1 21 12 21Z',
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14',
  volume: 'M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8',
  time: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  __check: 'M5 12.5l4.5 4.5L19 7',
  goal: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h.01',
};

function Icon({ name }: { readonly name: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name] ?? ICONS.goal} />
    </svg>
  );
}

const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function Badge({ a }: { readonly a: Achievements['items'][number] }) {
  const pct = Math.round((a.value / a.target) * 100);
  return (
    <li className={`badge-item ${a.unlocked ? 'won' : ''}`}>
      <span className="badge-icon"><Icon name={a.icon} /></span>
      <div className="badge-body">
        <div className="badge-name">{a.name}{a.unlocked && <span className="badge-check"><Icon name="__check" /><span className="sr-only">Unlocked</span></span>}</div>
        <div className="badge-desc">{a.desc}</div>
        {!a.unlocked && (
          <div className="badge-progress" role="progressbar" aria-valuemin={0} aria-valuemax={a.target} aria-valuenow={a.value} aria-label={`${a.name} progress`}>
            <span className="meter-track"><span className="meter-fill" style={{ width: `${pct}%` }} /></span>
            <span className="badge-count">{fmt.format(a.value)} / {fmt.format(a.target)}</span>
          </div>
        )}
      </div>
    </li>
  );
}

export function AchievementsCard({ a }: { readonly a: Achievements }) {
  const next = a.items.find((i) => i.id === a.nextUp) ?? null;
  const toNext = a.nextRank ? a.nextRank.points - a.points : 0;
  const rankPct = a.nextRank ? Math.min(100, Math.round((a.points / a.nextRank.points) * 100)) : 100;
  return (
    <section className="card stack achievements">
      <div className="rank-head">
        <div>
          <div className="eyebrow">Your rank</div>
          <div className="rank-name">{a.rank}</div>
        </div>
        <div className="rank-meta">
          <div className="stat-num">{a.points}<small>/ {a.maxPoints} pts</small></div>
          <div className="stat-label">{a.unlocked} of {a.total} badges</div>
        </div>
      </div>
      <div className="rank-bar">
        <span className="meter-track"><span className="meter-fill" style={{ width: `${rankPct}%` }} /></span>
        <span className="small muted">{a.nextRank ? `${toNext} pt${toNext === 1 ? '' : 's'} to ${a.nextRank.name}` : 'Top rank reached'}</span>
      </div>
      {next && (
        <div className="next-up">
          <div className="eyebrow">Closest badge</div>
          <ul className="badge-list"><Badge a={next} /></ul>
        </div>
      )}
      {TIERS.map((t) => {
        const items = a.items.filter((i) => i.tier === t.key);
        const won = items.filter((i) => i.unlocked).length;
        return (
          <div key={t.key} className="tier-group">
            <h3 className={`tier-head tier-${t.key}`}>
              <span className="tier-plates" aria-hidden="true">{TIERS.map((x) => <i key={x.key} className={x.points <= t.points ? 'on' : ''} />)}</span>
              {t.label}
              <span className="tier-meta">{t.points} pt{t.points > 1 ? 's' : ''} each · {won}/{items.length}</span>
            </h3>
            <ul className="badge-list">{items.map((i) => <Badge key={i.id} a={i} />)}</ul>
          </div>
        );
      })}
      <p className="small muted">Ranks: Rookie, Regular at 5 pts, Grinder at 15, Iron at 30, Titan at 55</p>
    </section>
  );
}
