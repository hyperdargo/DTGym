// DTGym brand: an original mark (a "D" weight plate with a "T" cut through it) and the
// DTEmpire community watermark. Shared by the member site, admin and landing page.

export const BRAND = {
  name: 'DTGym',
  tagline: 'Train with a coach in your pocket.',
  community: 'DTEmpire',
  discordUrl: 'https://discord.gg/gst4RyQPxx',
  ember: '#ff5a1f',
  ink: '#0b0b0c',
} as const;

interface MarkProps {
  readonly size?: number;
  readonly title?: string;
  readonly className?: string;
}

/** Square app-icon style mark. */
export function DTGymMark({ size = 32, title = 'DTGym', className }: MarkProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={title}>
      <defs>
        <linearGradient id="dtg-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff7a2f" />
          <stop offset="1" stopColor="#e8380d" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#dtg-bg)" />
      {/* D plate */}
      <path d="M16 12h14c11.6 0 20 8.9 20 20s-8.4 20-20 20H16z" fill="#fff" />
      {/* T cut-out */}
      <path d="M21 20h22v6.5h-7.6V45h-6.8V26.5H21z" fill="#ef4a14" />
      {/* plate hub */}
      <circle cx="44.5" cy="32" r="2.4" fill="#ef4a14" />
    </svg>
  );
}

/** Mark + wordmark for headers. */
export function DTGymLogo({ size = 28, className }: MarkProps) {
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.32, fontWeight: 800, letterSpacing: '-0.02em', fontSize: size * 0.68 }}>
      <DTGymMark size={size} />
      <span>DT<span style={{ color: BRAND.ember }}>Gym</span></span>
    </span>
  );
}

/** Small fixed "by DTEmpire" badge linking to the community Discord. */
export function DTEmpireWatermark({ className }: { readonly className?: string }) {
  return (
    <a
      className={className}
      href={BRAND.discordUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Built by DTEmpire — join the Discord"
      style={{
        position: 'fixed', left: 12, bottom: 12, zIndex: 60, display: 'inline-flex', alignItems: 'center', gap: 6,
        padding: '5px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, textDecoration: 'none',
        color: 'rgb(255 255 255 / 0.86)', background: 'rgb(11 11 12 / 0.62)', backdropFilter: 'blur(8px)',
        border: '1px solid rgb(255 255 255 / 0.12)', opacity: 0.85,
      }}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19.3 5.3A16.6 16.6 0 0 0 15.2 4l-.5 1a15.4 15.4 0 0 0-5.4 0l-.5-1a16.6 16.6 0 0 0-4.1 1.3C2.1 9.2 1.4 13 1.7 16.7A16.7 16.7 0 0 0 6.8 19.3l1-1.6a10.7 10.7 0 0 1-1.7-.8l.4-.3a11.9 11.9 0 0 0 11 0l.4.3-1.7.8 1 1.6a16.7 16.7 0 0 0 5.1-2.6c.4-4.3-.7-8-3-11.4ZM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" /></svg>
      by DTEmpire
    </a>
  );
}
