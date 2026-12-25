export function getBallBadgeClasses(ball) {
  if (ball?.wicket) {
    return 'bg-kb-danger text-white border-kb-danger/80 shadow-soft';
  }
  if (ball?.batterRuns === 6) {
    return 'bg-kb-primary text-kb-on-primary border-kb-primary shadow-soft';
  }
  if (ball?.batterRuns === 4) {
    return 'bg-kb-gold/20 text-kb-gold border-kb-gold/50';
  }
  if (ball && !ball.isLegalDelivery) {
    return 'bg-amber-500/15 text-amber-300 border-amber-400/40';
  }
  if (ball?.extraType === 'bye' || ball?.extraType === 'leg_bye') {
    return 'bg-sky-500/15 text-sky-300 border-sky-400/40';
  }
  if (ball?.totalRuns === 0) {
    return 'bg-kb-surface text-kb-secondary border-kb-border';
  }
  return 'bg-kb-surface text-kb-text border-kb-border';
}

export function BallBadge({ ball, size = 'md', animate = false }) {
  const sizes = {
    sm: 'h-8 min-w-8 text-[11px] px-1.5',
    md: 'h-9 min-w-9 text-xs px-2',
    lg: 'h-11 min-w-11 text-xs px-2.5',
  };

  return (
    <span
      title={
        ball
          ? `${ball.oversDisplay}: ${ball.bowler} to ${ball.batter} (${ball.label})`
          : ''
      }
      className={`inline-flex shrink-0 items-center justify-center rounded-full border font-bold tracking-tight tabular-nums ${getBallBadgeClasses(ball)} ${sizes[size] || sizes.md} ${animate ? 'animate-ball-in' : ''}`}
    >
      {ball?.label ?? '·'}
    </span>
  );
}

export function TeamCrest({ shortName = 'TM', colorHex = '#00D68F', size = 'md' }) {
  const sizes = {
    sm: 'h-8 w-8 text-[11px] rounded-lg',
    md: 'h-11 w-11 text-xs rounded-xl',
    lg: 'h-14 w-14 text-sm rounded-2xl',
  };

  const safeColor =
    typeof colorHex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(colorHex)
      ? colorHex
      : '#00D68F';

  return (
    <span
      aria-hidden="true"
      style={{
        backgroundColor: `${safeColor}22`,
        borderColor: `${safeColor}66`,
        color: '#F8FAFC',
      }}
      className={`inline-flex shrink-0 items-center justify-center border font-display font-extrabold tracking-wider ${sizes[size] || sizes.md}`}
    >
      {String(shortName).slice(0, 3).toUpperCase()}
    </span>
  );
}

export function UserAvatar({ name = 'Fan', size = 'sm', accent = false }) {
  const initials = String(name || 'F')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const sizes = {
    xs: 'h-6 w-6 text-[10px]',
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-sm',
  };

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${
        accent
          ? 'bg-kb-primary text-kb-on-primary'
          : 'bg-kb-surface text-kb-text border border-kb-border'
      } ${sizes[size] || sizes.sm}`}
    >
      {initials || 'F'}
    </span>
  );
}

export default BallBadge;
