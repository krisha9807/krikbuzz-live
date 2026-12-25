import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  RefreshCw,
  Server,
  Timer,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import { checkHealth } from '../services/api';

const STACK_CHECKS = [
  'React + Vite + React Router',
  'Tailwind Broadcast Design System',
  'Axios API Client & Error Boundary',
  'Native WebSocket Replay & Reconnect',
  'Express, CORS & Request Logging',
  'Mongoose Persistence & Indexes',
];

export function SystemStatusPage() {
  const [state, setState] = useState({
    status: 'loading',
    payload: null,
    checkedAt: null,
    latencyMs: null,
    error: null,
  });

  const runCheck = useCallback(async () => {
    setState((prev) => ({ ...prev, status: 'loading', error: null }));
    const started = performance.now();
    try {
      const data = await checkHealth();
      const latencyMs = Math.round(performance.now() - started);
      setState({
        status: data?.status === 'ok' ? 'online' : 'offline',
        payload: data,
        checkedAt: new Date().toLocaleTimeString(),
        latencyMs,
        error: null,
      });
    } catch (err) {
      setState({
        status: 'offline',
        payload: null,
        checkedAt: new Date().toLocaleTimeString(),
        latencyMs: null,
        error: err.message,
      });
    }
  }, []);

  useEffect(() => {
    runCheck();
  }, [runCheck]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
            Diagnostics
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            System Status
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Live connectivity check between the frontend client and Express API.
          </p>
        </div>
        <Button onClick={runCheck} disabled={state.status === 'loading'} size="sm">
          <RefreshCw
            className={`h-4 w-4 ${state.status === 'loading' ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Run Health Check
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
              <Server className="h-4 w-4 text-kb-primary" aria-hidden="true" />
              Backend Health Endpoint
            </h2>
            <StatusBadge
              status={
                state.status === 'online'
                  ? 'live'
                  : state.status === 'loading'
                    ? 'loading'
                    : 'offline'
              }
              label={
                state.status === 'online'
                  ? 'HEALTHY'
                  : state.status === 'loading'
                    ? 'CHECKING'
                    : 'UNAVAILABLE'
              }
            />
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
              <dt className="text-xs text-kb-secondary">Endpoint</dt>
              <dd className="mt-1 font-mono text-xs font-semibold text-kb-text">
                GET /api/health
              </dd>
            </div>
            <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
              <dt className="text-xs text-kb-secondary">API Base URL</dt>
              <dd className="mt-1 font-mono text-xs text-kb-text break-all">
                {import.meta.env.VITE_API_BASE_URL || '/api'}
              </dd>
            </div>
            <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
              <dt className="flex items-center gap-1 text-xs text-kb-secondary">
                <Timer className="h-3 w-3" aria-hidden="true" />
                Latency
              </dt>
              <dd className="mt-1 font-display text-lg font-extrabold text-kb-primary tabular-nums">
                {state.latencyMs !== null ? `${state.latencyMs} ms` : '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
              <dt className="flex items-center gap-1 text-xs text-kb-secondary">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Last Checked
              </dt>
              <dd className="mt-1 font-mono text-xs text-kb-text tabular-nums">
                {state.checkedAt || '—'}
              </dd>
            </div>
          </dl>

          {state.status === 'loading' && (
            <LoadingSpinner label="Contacting backend server..." />
          )}

          {state.status === 'online' && state.payload && (
            <pre className="rounded-xl border border-kb-border bg-kb-bg p-3.5 font-mono text-xs text-kb-primary overflow-x-auto">
              {JSON.stringify(state.payload, null, 2)}
            </pre>
          )}

          {state.status === 'offline' && (
            <ErrorState
              title="Health check failed"
              message={state.error}
              onRetry={runCheck}
            />
          )}
        </Card>

        <Card className="space-y-4">
          <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
            <Activity className="h-4 w-4 text-kb-primary" aria-hidden="true" />
            Platform Readiness Checklist
          </h2>
          <ul className="divide-y divide-kb-border/60 text-sm">
            {STACK_CHECKS.map((item) => (
              <li key={item} className="flex items-center justify-between py-3 gap-3">
                <span className="text-kb-secondary">{item}</span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-kb-primary shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Ready
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

export default SystemStatusPage;
