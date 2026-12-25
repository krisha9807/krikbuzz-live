const STATUS_STYLES = {
  online: 'bg-kb-primary/15 text-kb-accent border-kb-primary/40',
  offline: 'bg-red-500/15 text-red-400 border-red-500/40',
  loading: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  planned: 'bg-kb-border/50 text-kb-secondary border-kb-border',
};

const DOT_STYLES = {
  online: 'bg-kb-accent',
  offline: 'bg-red-400',
  loading: 'bg-amber-300 animate-pulse',
  planned: 'bg-kb-secondary',
};

export function StatusBadge({ status = 'planned', label }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium tracking-wide ${STATUS_STYLES[status] || STATUS_STYLES.planned}`}
    >
      <span
        aria-hidden="true"
        className={`h-2 w-2 rounded-full ${DOT_STYLES[status] || DOT_STYLES.planned}`}
      />
      {label}
    </span>
  );
}

export default StatusBadge;
