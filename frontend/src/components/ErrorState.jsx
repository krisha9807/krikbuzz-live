import { AlertCircle, RefreshCw } from 'lucide-react';
import Button from './Button';

export function ErrorState({ title = 'Request failed', message, onRetry }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-kb-danger/35 bg-kb-danger/10 p-4 text-sm"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="h-4 w-4 text-kb-danger shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-kb-danger">{title}</p>
          {message && <p className="mt-1 text-kb-text/80 text-xs leading-relaxed">{message}</p>}
          {onRetry && (
            <div className="mt-3">
              <Button variant="secondary" size="sm" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ErrorState;
