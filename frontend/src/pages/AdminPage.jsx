import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  LayoutDashboard,
  MessageSquare,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  StepForward,
  Target,
  Users,
  Wifi,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { UserAvatar } from '../components/BroadcastUI';
import { useToast } from '../context/ToastContext';
import {
  fetchAdminOverview,
  fetchAdminUsers,
  simulateMatchAction,
} from '../services/api';

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'simulator', label: 'Simulator', icon: Cpu },
  { id: 'matches', label: 'Matches', icon: Radio },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'ai', label: 'AI & Errors', icon: Sparkles },
];

export function AdminPage() {
  const { pushToast } = useToast();
  const [section, setSection] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const [intervalMs, setIntervalMs] = useState(3000);

  const loadDashboard = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    else setRefreshing(true);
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
      setRefreshing(false);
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
    {
      label: 'Total Users',
      value: stats.totalUsers ?? '—',
      sub: `${stats.fanUsers ?? 0} fans · ${stats.adminUsers ?? 0} admins`,
      icon: Users,
      tone: 'text-sky-300 bg-sky-500/12 border-sky-400/25',
    },
    {
      label: 'Active WS Clients',
      value: stats.activeConnections ?? '—',
      sub: 'Connected right now',
      icon: Wifi,
      tone: 'text-kb-primary bg-kb-primary/12 border-kb-primary/25',
    },
    {
      label: 'Match Status',
      value: primaryMatch?.status || 'NONE',
      sub: primaryMatch ? `${primaryMatch.currentScore}/${primaryMatch.wickets} (${primaryMatch.overs} ov)` : 'No active match',
      icon: Radio,
      tone: 'text-kb-gold bg-kb-gold/12 border-kb-gold/25',
    },
    {
      label: 'Total Deliveries',
      value: stats.totalDeliveries ?? '—',
      sub: 'Persisted balls',
      icon: Activity,
      tone: 'text-kb-primary bg-kb-primary/12 border-kb-primary/25',
    },
    {
      label: 'Total Predictions',
      value: stats.totalPredictions ?? '—',
      sub: 'Submitted picks',
      icon: Target,
      tone: 'text-kb-gold bg-kb-gold/12 border-kb-gold/25',
    },
    {
      label: 'Chat Activity',
      value: stats.totalChatMessages ?? '—',
      sub: `${stats.chatLastHour ?? 0} in last hour`,
      icon: MessageSquare,
      tone: 'text-sky-300 bg-sky-500/12 border-sky-400/25',
    },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-6 animate-fade-up">
      {/* Responsive Admin Sub-Sidebar */}
      <aside className="lg:w-56 shrink-0">
        <Card className="p-3 lg:sticky lg:top-20 space-y-2">
          <div className="flex items-center gap-2 px-2.5 pt-1 pb-1.5 border-b border-kb-border/60">
            <ShieldCheck className="h-4 w-4 text-kb-gold" aria-hidden="true" />
            <p className="text-xs font-bold uppercase tracking-wider text-kb-gold">
              Admin Console
            </p>
          </div>
          <nav aria-label="Admin sections" className="flex flex-wrap lg:flex-col gap-1">
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                    active
                      ? 'bg-kb-primary/15 text-kb-primary border border-kb-primary/35'
                      : 'text-kb-secondary hover:text-kb-text hover:bg-kb-surface/60 border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div className="pt-2 border-t border-kb-border">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => loadDashboard(false)}
              disabled={refreshing}
              className="w-full"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh Metrics
            </Button>
          </div>
        </Card>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-kb-gold">
              Operations
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
              Admin Dashboard
            </h1>
            <p className="mt-1 text-sm text-kb-secondary">
              Server-side RBAC verified · Live MongoDB, WebSocket, Simulator &amp; Gemini telemetry.
            </p>
          </div>
          <StatusBadge
            status={error ? 'offline' : loading ? 'loading' : 'gold'}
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
                {statCards.map((s) => {
                  const Icon = s.icon;
                  return (
                    <Card key={s.label} className="p-5 flex items-start justify-between gap-3" hover>
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                          {s.label}
                        </p>
                        <p className="font-display text-3xl font-extrabold text-kb-text tabular-nums truncate">
                          {s.value}
                        </p>
                        <p className="text-xs text-kb-secondary">{s.sub}</p>
                      </div>
                      <span
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${s.tone}`}
                      >
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Simulator Controls & Monitoring */}
            {(section === 'overview' || section === 'simulator') && (
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
                      <Cpu className="h-4 w-4 text-kb-primary" aria-hidden="true" />
                      Demo Match Simulator
                    </h2>
                    <p className="mt-0.5 text-xs text-kb-secondary font-mono break-all">
                      POST /api/matches/demo/simulate · Lease: {simulator.ownerId || '—'}
                    </p>
                  </div>
                  <StatusBadge
                    status={simulator.isRunning ? 'live' : 'planned'}
                    label={simulator.isRunning ? 'RUNNING' : 'STOPPED'}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-kb-secondary">
                    Tick Interval
                    <select
                      value={intervalMs}
                      onChange={(e) => setIntervalMs(Number(e.target.value))}
                      disabled={simulator.isRunning || simBusy}
                      className="rounded-xl border border-kb-border bg-kb-bg px-3 py-1.5 text-xs text-kb-text focus:border-kb-primary focus:outline-none"
                    >
                      <option value={1000}>1s (Fast)</option>
                      <option value={2000}>2s</option>
                      <option value={3000}>3s (Default)</option>
                      <option value={5000}>5s</option>
                    </select>
                  </label>

                  <Button
                    size="sm"
                    onClick={() => handleSimulate('start')}
                    disabled={simBusy || simulator.isRunning}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Start
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleSimulate('stop')}
                    disabled={simBusy || !simulator.isRunning}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    Stop
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSimulate('step')}
                    disabled={simBusy}
                  >
                    <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
                    Step +1 Ball
                  </Button>
                </div>
              </Card>
            )}

            {/* Match Monitoring Table */}
            {(section === 'overview' || section === 'matches') && (
              <Card className="p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-kb-border flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-kb-text">
                    Match Monitoring
                  </h2>
                  <span className="text-xs text-kb-secondary tabular-nums">
                    {overview.matches?.length || 0} tracked
                  </span>
                </div>
                {overview.matches?.length === 0 ? (
                  <div className="p-6">
                    <EmptyState icon={Radio} title="No matches in database" />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-sm">
                      <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                        <tr>
                          <th scope="col" className="px-5 py-3">Match</th>
                          <th scope="col" className="px-5 py-3">Status</th>
                          <th scope="col" className="px-5 py-3">Score</th>
                          <th scope="col" className="px-5 py-3 text-right">Seq</th>
                          <th scope="col" className="px-5 py-3 text-right">Balls</th>
                          <th scope="col" className="px-5 py-3 text-right">Predictions</th>
                          <th scope="col" className="px-5 py-3 text-right">Chat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-kb-border/60">
                        {overview.matches.map((m) => (
                          <tr key={m.matchId} className="hover:bg-kb-surface/30 transition-colors">
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-kb-text">{m.title}</p>
                              <p className="font-mono text-xs text-kb-secondary">{m.matchId}</p>
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusBadge status="live" label={m.status} />
                            </td>
                            <td className="px-5 py-3.5 font-mono font-semibold text-kb-text tabular-nums">
                              {m.currentScore}/{m.wickets} ({m.overs})
                            </td>
                            <td className="px-5 py-3.5 text-right font-mono font-bold text-kb-primary tabular-nums">
                              #{m.lastSeq}
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums text-kb-secondary">
                              {m.stats?.deliveries ?? 0}
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums text-kb-secondary">
                              {m.stats?.predictions ?? 0}
                            </td>
                            <td className="px-5 py-3.5 text-right tabular-nums text-kb-secondary">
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
                  <h2 className="font-display text-base font-bold text-kb-text">
                    Registered Users
                  </h2>
                  <span className="text-xs text-kb-secondary">
                    {users.length} accounts · passwords excluded
                  </span>
                </div>
                {users.length === 0 ? (
                  <div className="p-6">
                    <EmptyState icon={Users} title="No users registered" />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-sm">
                      <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                        <tr>
                          <th scope="col" className="px-5 py-3">User</th>
                          <th scope="col" className="px-5 py-3">Email</th>
                          <th scope="col" className="px-5 py-3">Role</th>
                          <th scope="col" className="px-5 py-3 text-right">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-kb-border/60">
                        {users.map((u) => (
                          <tr key={u.id} className="hover:bg-kb-surface/30 transition-colors">
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar
                                  name={u.name}
                                  size="xs"
                                  accent={u.role === 'admin'}
                                />
                                <span className="font-medium text-kb-text">{u.name}</span>
                              </div>
                            </td>
                            <td className="px-5 py-3 text-kb-secondary">{u.email}</td>
                            <td className="px-5 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                  u.role === 'admin'
                                    ? 'border-kb-gold/35 bg-kb-gold/12 text-kb-gold'
                                    : 'border-kb-primary/35 bg-kb-primary/12 text-kb-primary'
                                }`}
                              >
                                {u.role}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right text-xs text-kb-secondary tabular-nums">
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
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-kb-primary" aria-hidden="true" />
                      Gemini AI Service
                    </h2>
                    <StatusBadge
                      status={ai.configured ? 'live' : 'offline'}
                      label={ai.configured ? 'CONFIGURED' : 'NOT CONFIGURED'}
                    />
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
                      <dt className="text-xs text-kb-secondary">Active Model</dt>
                      <dd className="mt-1 font-mono text-xs font-semibold text-kb-text break-all">
                        {ai.model || '—'}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
                      <dt className="text-xs text-kb-secondary">Timeout</dt>
                      <dd className="mt-1 font-display font-bold text-kb-text tabular-nums">
                        {ai.timeoutMs || 0} ms
                      </dd>
                    </div>
                    <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
                      <dt className="text-xs text-kb-secondary">Commentary Ready</dt>
                      <dd className="mt-1 font-display text-lg font-extrabold text-kb-primary tabular-nums">
                        {ai.commentary?.ready ?? 0}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
                      <dt className="text-xs text-kb-secondary">Fallback / Pending</dt>
                      <dd className="mt-1 font-display text-lg font-bold text-kb-text tabular-nums">
                        {ai.commentary?.fallback ?? 0} / {ai.commentary?.pending ?? 0}
                      </dd>
                    </div>
                  </dl>
                </Card>

                <Card className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-kb-gold" aria-hidden="true" />
                      Recent Errors
                    </h2>
                    <span className="text-xs text-kb-secondary tabular-nums">
                      {recentErrors.length} logged
                    </span>
                  </div>
                  {recentErrors.length === 0 ? (
                    <EmptyState
                      icon={ShieldCheck}
                      title="No recent errors"
                      description="All HTTP, WebSocket, and AI services are operating cleanly."
                    />
                  ) : (
                    <ul className="space-y-2 max-h-64 overflow-y-auto text-xs pr-1">
                      {recentErrors.map((errItem) => (
                        <li
                          key={errItem.id}
                          className="rounded-xl border border-kb-danger/35 bg-kb-danger/10 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between font-mono text-kb-danger gap-2">
                            <span className="font-semibold">
                              {errItem.scope} · {errItem.code}
                            </span>
                            <span className="text-[11px] opacity-80 shrink-0 tabular-nums">
                              {new Date(errItem.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-kb-text break-words leading-snug">{errItem.message}</p>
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
