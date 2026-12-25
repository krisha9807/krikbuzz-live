import Button from './Button';

export function ErrorState({ title = 'Request failed', message, onRetry }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm"
    >
      <p className="font-semibold text-red-300">{title}</p>
      {message && <p className="mt-1 text-kb-secondary">{message}</p>}
      {onRetry && (
        <div className="mt-3">
          <Button variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}

export default ErrorState;
