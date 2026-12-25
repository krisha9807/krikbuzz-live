import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
  Zap,
} from 'lucide-react';

const ToastContext = createContext(null);

const TONE_CONFIG = {
  success: {
    container: 'border-kb-primary/45 bg-kb-card/95 text-kb-text',
    accent: 'text-kb-primary',
    label: 'Success',
    icon: CheckCircle2,
  },
  info: {
    container: 'border-sky-400/35 bg-kb-card/95 text-kb-text',
    accent: 'text-sky-300',
    label: 'Update',
    icon: Info,
  },
  warning: {
    container: 'border-kb-gold/45 bg-kb-card/95 text-kb-text',
    accent: 'text-kb-gold',
    label: 'Notice',
    icon: AlertTriangle,
  },
  error: {
    container: 'border-kb-danger/50 bg-kb-card/95 text-kb-text',
    accent: 'text-kb-danger',
    label: 'Error',
    icon: XCircle,
  },
  wicket: {
    container: 'border-kb-danger/70 bg-[#221015]/95 text-white',
    accent: 'text-kb-danger',
    label: 'WICKET',
    icon: Zap,
  },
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
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2.5"
      >
        {toasts.map((toast) => {
          const cfg = TONE_CONFIG[toast.tone] || TONE_CONFIG.info;
          const Icon = cfg.icon;
          return (
            <div
              key={toast.id}
              role={toast.tone === 'error' || toast.tone === 'wicket' ? 'alert' : 'status'}
              className={`pointer-events-auto rounded-2xl border p-3.5 shadow-card backdrop-blur animate-fade-up ${cfg.container}`}
            >
              <div className="flex items-start gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 mt-0.5 ${cfg.accent}`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-[11px] font-bold uppercase tracking-wider ${cfg.accent}`}>
                    {toast.title || cfg.label}
                  </p>
                  <p className="mt-0.5 text-sm leading-snug break-words text-kb-text">
                    {toast.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="rounded-lg p-1 text-kb-secondary hover:bg-kb-surface hover:text-kb-text transition-colors"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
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
