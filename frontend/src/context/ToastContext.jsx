import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

const ToastContext = createContext(null);

const TONE_STYLES = {
  success: 'border-kb-accent/50 bg-kb-card text-kb-text',
  info: 'border-blue-400/40 bg-kb-card text-kb-text',
  warning: 'border-amber-400/50 bg-kb-card text-amber-100',
  error: 'border-red-500/50 bg-kb-card text-red-100',
  wicket: 'border-red-500/70 bg-red-950/90 text-red-50',
};

const TONE_LABELS = {
  success: 'Success',
  info: 'Update',
  warning: 'Notice',
  error: 'Error',
  wicket: 'WICKET',
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ title, message, tone = 'info', durationMs = 4500 }) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, message, tone }]);

      if (durationMs > 0) {
        setTimeout(() => {
          dismiss(id);
        }, durationMs);
      }
      return id;
    },
    [dismiss]
  );

  const value = useMemo(
    () => ({ pushToast, dismiss }),
    [pushToast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' || toast.tone === 'wicket' ? 'alert' : 'status'}
            className={`pointer-events-auto rounded-xl border p-3.5 shadow-card backdrop-blur ${TONE_STYLES[toast.tone] || TONE_STYLES.info}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-kb-accent">
                  {toast.title || TONE_LABELS[toast.tone] || 'Notice'}
                </p>
                <p className="mt-0.5 text-sm leading-snug break-words">
                  {toast.message}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="rounded px-1.5 py-0.5 text-xs text-kb-secondary hover:text-kb-text"
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside a ToastProvider.');
  }
  return ctx;
}

export default ToastContext;
