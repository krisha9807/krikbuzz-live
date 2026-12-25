import { useCallback, useEffect, useState } from 'react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import { checkHealth } from '../services/api';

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
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-kb-text">System Status</h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Live connectivity check between the Vite frontend and Express API.
          </p>
        </div>
        <Button onClick={runCheck} disabled={state.status === 'loading'}>
          Run Health Check
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-kb-text">
              Backend Health Endpoint
            </h2>
            <StatusBadge
              status={state.status}
              label={
                state.status === 'online'
                  ? 'Healthy'
                  : state.status === 'loading'
                    ? 'Checking'
                    : 'Unavailable'
              }
            />
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-kb-secondary">Endpoint</dt>
              <dd className="mt-1 font-mono text-kb-text">GET /api/health</dd>
            </div>
            <div>
              <dt className="text-kb-secondary">API Base URL</dt>
              <dd className="mt-1 font-mono text-kb-text break-all">
                {import.meta.env.VITE_API_BASE_URL || '/api'}
              </dd>
            </div>
            <div>
              <dt className="text-kb-secondary">Latency</dt>
              <dd className="mt-1 text-kb-text">
                {state.latencyMs !== null ? `${state.latencyMs} ms` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-kb-secondary">Last Checked</dt>
              <dd className="mt-1 text-kb-text">{state.checkedAt || '—'}</dd>
            </div>
          </dl>

          {state.status === 'loading' && (
            <LoadingSpinner label="Contacting backend server..." />
          )}

          {state.status === 'online' && state.payload && (
            <pre className="rounded-lg border border-kb-border bg-kb-bg p-3 font-mono text-xs text-kb-accent overflow-x-auto">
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
          <h2 className="text-base font-semibold text-kb-text">
            Phase 1 Foundation Checklist
          </h2>
          <ul className="space-y-2 text-sm text-kb-secondary">
            <li className="flex items-center justify-between border-b border-kb-border pb-2">
              <span>React + Vite + React Router</span>
              <span className="text-kb-accent font-medium">Ready</span>
            </li>
            <li className="flex items-center justify-between border-b border-kb-border pb-2">
              <span>Tailwind Sports-Tech Theme</span>
              <span className="text-kb-accent font-medium">Ready</span>
            </li>
            <li className="flex items-center justify-between border-b border-kb-border pb-2">
              <span>Axios API Client &amp; Error Boundary</span>
              <span className="text-kb-accent font-medium">Ready</span>
            </li>
            <li className="flex items-center justify-between border-b border-kb-border pb-2">
              <span>Express, CORS &amp; Request Logging</span>
              <span className="text-kb-accent font-medium">Ready</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Mongoose Connection Module</span>
              <span className="text-kb-accent font-medium">Ready</span>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

export default SystemStatusPage;
