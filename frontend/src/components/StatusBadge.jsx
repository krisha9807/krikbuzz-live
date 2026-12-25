const STATUS_STYLES = {
  online: 'bg-kb-primary/12 text-kb-primary border-kb-primary/35',
  live: 'bg-kb-primary/15 text-kb-primary border-kb-primary/40',
  offline: 'bg-kb-danger/12 text-kb-danger border-kb-danger/35',
  error: 'bg-kb-danger/12 text-kb-danger border-kb-danger/35',
  loading: 'bg-kb-gold/12 text-kb-gold border-kb-gold/35',
  gold: 'bg-kb-gold/12 text-kb-gold border-kb-gold/35',
  planned: 'bg-kb-surface text-kb-secondary border-kb-border',
};

const DOT_STYLES = {
  online: 'bg-kb-primary',
  live: 'bg-kb-primary animate-pulse-dot',
  offline: 'bg-kb-danger',
  error: 'bg-kb-danger',
  loading: 'bg-kb-gold animate-pulse',
  gold: 'bg-kb-gold',
  planned: 'bg-kb-secondary',
};

export function StatusBadge({ status = 'planned', label, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap ${STATUS_STYLES[status] || STATUS_STYLES.planned} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${DOT_STYLES[status] || DOT_STYLES.planned}`}
      />
      {label}
    </span>
  );
}

export default StatusBadge;
