import { useCallback, useEffect, useState } from 'react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { useToast } from '../context/ToastContext';
import {
  fetchAdminOverview,
  fetchAdminUsers,
  simulateMatchAction,
} from '../services/api';

const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'simulator', label: 'Simulator' },
  { id: 'matches', label: 'Matches' },
  { id: 'users', label: 'Users' },
  { id: 'ai', label: 'AI & Errors' },
];

export function AdminPage() {
  const { pushToast } = useToast();
  const [section, setSection] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const [intervalMs, setIntervalMs] = useState(3000);

  const loadDashboard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [ovData, userData] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminUsers(),
      ]);
      setOverview(ovData);
      setUsers(userData.users || []);
      if (ovData?.simulator?.intervalMs) {
        setIntervalMs(ovData.simulator.intervalMs);
      }
      setError('');
    } catch (err) {
      setError(err.message || 'Failed to load admin telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(true);
  }, [loadDashboard]);

  const handleSimulate = async (action) => {
    setSimBusy(true);
    try {
      const payload = action === 'start' ? { action, intervalMs } : { action };
      const res = await simulateMatchAction('demo', payload);
      pushToast({
        tone: 'success',
        title: `Simulator: ${action.toUpperCase()}`,
        message:
          action === 'step'
            ? `Recorded seq #${res.ball?.seq} (${res.ball?.label}) · Score ${res.match?.currentScore}/${res.match?.wickets}`
            : `Action "${action}" executed cleanly.`,
      });
      await loadDashboard(false);
    } catch (err) {
      pushToast({
        tone: err.status === 409 ? 'warning' : 'error',
        title: 'Simulator Control',
        message: err.message || 'Simulation action failed.',
      });
    } finally {
      setSimBusy(false);
    }
  };

  const stats = overview?.stats || {};
  const primaryMatch = overview?.matches?.[0] || null;
  const simulator = overview?.simulator || {};
  const ai = overview?.aiService || {};
  const recentErrors = overview?.recentErrors || [];

  const statCards = [
    { label: 'Total Users', value: stats.totalUsers ?? '—', sub: `${stats.fanUsers ?? 0} fans · ${stats.adminUsers ?? 0} admins` },
    { label: 'Active WS Clients', value: stats.activeConnections ?? '—', sub: 'Connected right now' },
    { label: 'Match Status', value: primaryMatch?.status || 'NONE', sub: primaryMatch ? `${primaryMatch.currentScore}/${primaryMatch.wickets} (${primaryMatch.overs} ov)` : 'No active match' },
    { label: 'Total Deliveries', value: stats.totalDeliveries ?? '—', sub: 'Persisted balls' },
    { label: 'Total Predictions', value: stats.totalPredictions ?? '—', sub: 'Submitted picks' },
    { label: 'Chat Activity', value: stats.totalChatMessages ?? '—', sub: `${stats.chatLastHour ?? 0} in last hour` },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-6">
      {/* Responsive Admin Sidebar */}
      <aside className="lg:w-56 shrink-0">
        <Card className="p-3 lg:sticky lg:top-20 space-y-2">
          <p className="px-2 pt-1 text-xs font-semibold uppercase tracking-wider text-kb-secondary">
            Admin Console
          </p>
          <nav aria-label="Admin sections" className="flex flex-wrap lg:flex-col gap-1">
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                aria-current={section === item.id ? 'page' : undefined}
                className={`rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                  section === item.id
                    ? 'bg-kb-primary/20 text-kb-accent border border-kb-primary/40'
                    : 'text-kb-secondary hover:text-kb-text hover:bg-kb-bg/60 border border-transparent'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="pt-2 border-t border-kb-border">
            <Button
              variant="secondary"
              onClick={() => loadDashboard(false)}
              className="w-full text-xs py-1.5"
            >
              Refresh Metrics
            </Button>
          </div>
        </Card>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-kb-text">Operations Dashboard</h1>
            <p className="mt-1 text-sm text-kb-secondary">
              Server-side RBAC verified · Live MongoDB, WebSocket, Simulator &amp; Gemini telemetry.
            </p>
          </div>
          <StatusBadge
            status={error ? 'offline' : loading ? 'loading' : 'online'}
            label={error ? 'DEGRADED' : loading ? 'LOADING' : 'ADMIN AUTHORIZED'}
          />
        </div>

        {loading && (
          <Card>
            <LoadingSpinner label="Loading live admin telemetry..." />
          </Card>
        )}

        {!loading && error && (
          <ErrorState
            title="Admin telemetry error"
            message={error}
            onRetry={() => loadDashboard(true)}
          />
        )}

        {!loading && overview && (
          <>
            {/* Overview Stat Cards */}
            {(section === 'overview' || section === 'matches') && (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {statCards.map((s) => (
                  <Card key={s.label} className="p-5 space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                      {s.label}
                    </p>
                    <p className="text-3xl font-extrabold text-kb-text tabular-nums">
                      {s.value}
                    </p>
                    <p className="text-xs text-kb-secondary">{s.sub}</p>
                  </Card>
                ))}
              </div>
            )}

            {/* Simulator Controls & Monitoring */}
            {(section === 'overview' || section === 'simulator') && (
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-kb-text">
                      Demo Match Simulator Monitoring
                    </h2>
                    <p className="text-xs text-kb-secondary font-mono">
                      POST /api/matches/demo/simulate · Owner: {simulator.ownerId || '—'}
                    </p>
                  </div>
                  <StatusBadge
                    status={simulator.isRunning ? 'online' : 'planned'}
                    label={simulator.isRunning ? 'RUNNING' : 'STOPPED'}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-kb-secondary">
                    Interval:
                    <select
                      value={intervalMs}
                      onChange={(e) => setIntervalMs(Number(e.target.value))}
                      disabled={simulator.isRunning || simBusy}
                      className="rounded-lg border border-kb-border bg-kb-bg px-2.5 py-1.5 text-xs text-kb-text focus:border-kb-accent focus:outline-none"
                    >
                      <option value={1000}>1s (Fast)</option>
                      <option value={2000}>2s</option>
                      <option value={3000}>3s (Default)</option>
                      <option value={5000}>5s</option>
                    </select>
                  </label>

                  <Button
                    onClick={() => handleSimulate('start')}
                    disabled={simBusy || simulator.isRunning}
                    className="px-3.5 py-1.5 text-xs"
                  >
                    Start Simulator
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => handleSimulate('stop')}
                    disabled={simBusy || !simulator.isRunning}
                    className="px-3.5 py-1.5 text-xs"
                  >
                    Stop Simulator
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => handleSimulate('step')}
                    disabled={simBusy}
                    className="px-3.5 py-1.5 text-xs"
                  >
                    Step +1 Ball
                  </Button>
                </div>
              </Card>
            )}

            {/* Match Monitoring Table */}
            {(section === 'overview' || section === 'matches') && (
              <Card className="p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-kb-border flex items-center justify-between">
                  <h2 className="text-base font-semibold text-kb-text">Match Monitoring</h2>
                  <span className="text-xs text-kb-secondary">
                    {overview.matches?.length || 0} tracked
                  </span>
                </div>
                {overview.matches?.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No matches in database" />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-sm">
                      <thead className="border-b border-kb-border bg-kb-bg/60 text-xs uppercase text-kb-secondary">
                        <tr>
                          <th scope="col" className="px-4 py-3">Match</th>
                          <th scope="col" className="px-4 py-3">Status</th>
                          <th scope="col" className="px-4 py-3">Score</th>
                          <th scope="col" className="px-4 py-3 text-right">Seq</th>
                          <th scope="col" className="px-4 py-3 text-right">Balls</th>
                          <th scope="col" className="px-4 py-3 text-right">Predictions</th>
                          <th scope="col" className="px-4 py-3 text-right">Chat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-kb-border/60">
                        {overview.matches.map((m) => (
                          <tr key={m.matchId}>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-kb-text">{m.title}</p>
                              <p className="font-mono text-xs text-kb-secondary">{m.matchId}</p>
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status="online" label={m.status} />
                            </td>
                            <td className="px-4 py-3 font-mono text-kb-text tabular-nums">
                              {m.currentScore}/{m.wickets} ({m.overs})
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-kb-accent tabular-nums">
                              #{m.lastSeq}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-kb-secondary">
                              {m.stats?.deliveries ?? 0}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-kb-secondary">
                              {m.stats?.predictions ?? 0}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-kb-secondary">
                              {m.stats?.chatMessages ?? 0}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}

            {/* User Directory (Zero Password Exposure) */}
            {(section === 'overview' || section === 'users') && (
              <Card className="p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-kb-border flex items-center justify-between">
                  <h2 className="text-base font-semibold text-kb-text">Registered Users</h2>
                  <span className="text-xs text-kb-secondary">
                    {users.length} accounts (passwords excluded)
                  </span>
                </div>
                {users.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No users registered" />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-sm">
                      <thead className="border-b border-kb-border bg-kb-bg/60 text-xs uppercase text-kb-secondary">
                        <tr>
                          <th scope="col" className="px-4 py-3">Name</th>
                          <th scope="col" className="px-4 py-3">Email</th>
                          <th scope="col" className="px-4 py-3">Role</th>
                          <th scope="col" className="px-4 py-3 text-right">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-kb-border/60">
                        {users.map((u) => (
                          <tr key={u.id}>
                            <td className="px-4 py-3 font-medium text-kb-text">{u.name}</td>
                            <td className="px-4 py-3 text-kb-secondary">{u.email}</td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                  u.role === 'admin'
                                    ? 'bg-amber-400/20 text-amber-300'
                                    : 'bg-kb-primary/20 text-kb-accent'
                                }`}
                              >
                                {u.role}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right text-xs text-kb-secondary tabular-nums">
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}

            {/* AI Service Status & Recent Errors */}
            {(section === 'overview' || section === 'ai') && (
              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-kb-text">
                      Gemini AI Service Status
                    </h2>
                    <StatusBadge
                      status={ai.configured ? 'online' : 'offline'}
                      label={ai.configured ? 'CONFIGURED' : 'NOT CONFIGURED'}
                    />
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-xs text-kb-secondary">Active Model</dt>
                      <dd className="mt-0.5 font-mono text-kb-text">{ai.model || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-kb-secondary">Timeout</dt>
                      <dd className="mt-0.5 text-kb-text tabular-nums">{ai.timeoutMs || 0} ms</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-kb-secondary">Commentary Ready</dt>
                      <dd className="mt-0.5 font-semibold text-kb-accent tabular-nums">
                        {ai.commentary?.ready ?? 0}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-kb-secondary">Fallback / Pending</dt>
                      <dd className="mt-0.5 text-kb-text tabular-nums">
                        {ai.commentary?.fallback ?? 0} / {ai.commentary?.pending ?? 0}
                      </dd>
                    </div>
                  </dl>
                </Card>

                <Card className="space-y-3">
                  <h2 className="text-base font-semibold text-kb-text">Recent Errors</h2>
                  {recentErrors.length === 0 ? (
                    <EmptyState
                      title="No recent errors"
                      description="All HTTP, WebSocket, and AI services are running cleanly."
                    />
                  ) : (
                    <ul className="space-y-2 max-h-60 overflow-y-auto text-xs">
                      {recentErrors.map((errItem) => (
                        <li
                          key={errItem.id}
                          className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between font-mono text-red-300">
                            <span>{errItem.scope} · {errItem.code}</span>
                            <span>{new Date(errItem.timestamp).toLocaleTimeString()}</span>
                          </div>
                          <p className="text-kb-text break-words">{errItem.message}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default AdminPage;
