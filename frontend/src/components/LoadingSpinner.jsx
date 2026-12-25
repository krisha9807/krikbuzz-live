export function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div role="status" className="inline-flex items-center gap-3 text-sm text-kb-secondary">
      <span
        aria-hidden="true"
        className="h-4 w-4 rounded-full border-2 border-kb-border border-t-kb-primary animate-spin"
      />
      <span>{label}</span>
    </div>
  );
}

export default LoadingSpinner;
