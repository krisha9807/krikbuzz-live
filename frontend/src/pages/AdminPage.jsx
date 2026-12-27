import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Globe,
  LayoutDashboard,
  MessageSquare,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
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
import { fetchAdminOverview, fetchAdminUsers } from '../services/api';

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'provider', label: 'Live Provider', icon: Globe },
  { id: 'matches', label: 'Live Matches', icon: Radio },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'ai', label: 'AI & Errors', icon: Sparkles },
];

export function AdminPage() {
  const [section, setSection] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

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

  const stats = overview?.stats || {};
  const liveProvider = overview?.liveProvider || {};
  const stream = liveProvider.stream || {};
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
      label: 'Live Cricket Matches',
      value: stats.liveMatchCount ?? 0,
      sub: 'Verified SportScore feed',
      icon: Radio,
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
              Real live-cricket telemetry · Demo simulator controls permanently removed.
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
            {(section === 'overview' || section === 'matches') && (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
                      <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${s.tone}`}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Real Live Cricket Provider Status */}
            {(section === 'overview' || section === 'provider') && (
              <Card className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
                      <Globe className="h-4 w-4 text-kb-primary" aria-hidden="true" />
                      Live Cricket Provider ({liveProvider.provider || 'SportScore'})
                    </h2>
                    <p className="mt-0.5 text-xs text-kb-secondary">
                      Real-data mode only · Periodic polling every {liveProvider.pollIntervalSeconds || 60}s (cache TTL {liveProvider.cacheTtlSeconds || 60}s)
                    </p>
                  </div>
                  <StatusBadge
                    status={liveProvider.configured ? (stream.lastError ? 'loading' : 'live') : 'offline'}
                    label={liveProvider.configured ? (stream.lastError ? 'DEGRADED' : 'CONNECTED') : 'NOT CONFIGURED'}
                  />
                </div>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3">
                    <dt className="text-kb-secondary">Update Mode</dt>
                    <dd className="mt-1 font-semibold text-kb-text uppercase">{liveProvider.updateMode || 'periodic'}</dd>
                  </div>
                  <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3">
                    <dt className="text-kb-secondary">Live Matches</dt>
                    <dd className="mt-1 font-display text-lg font-extrabold text-kb-primary tabular-nums">{stream.liveMatchCount ?? 0}</dd>
                  </div>
                  <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3">
                    <dt className="text-kb-secondary">Stream Seq</dt>
                    <dd className="mt-1 font-mono font-bold text-kb-text tabular-nums">#{stream.liveSeq ?? 0}</dd>
                  </div>
                  <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3">
                    <dt className="text-kb-secondary">Last Polled</dt>
                    <dd className="mt-1 font-mono text-kb-text">
                      {stream.lastPolledAt ? new Date(stream.lastPolledAt).toLocaleTimeString() : '—'}
                    </dd>
                  </div>
                </dl>
                {stream.lastError && (
                  <p className="rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-3 py-2 text-xs text-kb-gold">
                    Last provider error: {stream.lastError}
                  </p>
                )}
              </Card>
            )}

            {/* Real Live Match Monitoring */}
            {(section === 'overview' || section === 'matches') && (
              <Card className="p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-kb-border flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-kb-text">
                    Active Live Matches
                  </h2>
                  <span className="text-xs text-kb-secondary tabular-nums">
                    {overview.matches?.length || 0} live
                  </span>
                </div>
                {overview.matches?.length === 0 ? (
                  <div className="p-6">
                    <EmptyState icon={Radio} title="No live cricket matches currently." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                        <tr>
                          <th scope="col" className="px-5 py-3">Match</th>
                          <th scope="col" className="px-5 py-3">Status</th>
                          <th scope="col" className="px-5 py-3">Scores</th>
                          <th scope="col" className="px-5 py-3 text-right">Chat</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-kb-border/60">
                        {overview.matches.map((m) => (
                          <tr key={m.slug || m.matchId} className="hover:bg-kb-surface/30">
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-kb-text">{m.home} vs {m.away}</p>
                              <p className="font-mono text-xs text-kb-secondary">{m.slug}</p>
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusBadge status="live" label={m.statusText || 'LIVE'} />
                            </td>
                            <td className="px-5 py-3.5 font-mono text-xs text-kb-text tabular-nums">
                              {m.homeScore || '—'} · {m.awayScore || '—'}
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

            {/* User Directory */}
            {(section === 'overview' || section === 'users') && (
              <Card className="p-0 overflow-hidden">
                <div className="px-5 py-4 border-b border-kb-border flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-kb-text">Registered Users</h2>
                  <span className="text-xs text-kb-secondary">{users.length} accounts · passwords excluded</span>
                </div>
                {users.length === 0 ? (
                  <div className="p-6"><EmptyState icon={Users} title="No users registered" /></div>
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
                          <tr key={u.id} className="hover:bg-kb-surface/30">
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar name={u.name} size="xs" accent={u.role === 'admin'} />
                                <span className="font-medium text-kb-text">{u.name}</span>
                              </div>
                            </td>
                            <td className="px-5 py-3 text-kb-secondary">{u.email}</td>
                            <td className="px-5 py-3">
                              <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${u.role === 'admin' ? 'border-kb-gold/35 bg-kb-gold/12 text-kb-gold' : 'border-kb-primary/35 bg-kb-primary/12 text-kb-primary'}`}>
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

            {/* AI Service & Recent Errors */}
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
                      <dd className="mt-1 font-mono text-xs font-semibold text-kb-text break-all">{ai.model || '—'}</dd>
                    </div>
                    <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-3.5">
                      <dt className="text-xs text-kb-secondary">Timeout</dt>
                      <dd className="mt-1 font-display font-bold text-kb-text tabular-nums">{ai.timeoutMs || 0} ms</dd>
                    </div>
                  </dl>
                </Card>

                <Card className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-kb-text flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-kb-gold" aria-hidden="true" />
                      Recent Errors
                    </h2>
                    <span className="text-xs text-kb-secondary tabular-nums">{recentErrors.length} logged</span>
                  </div>
                  {recentErrors.length === 0 ? (
                    <EmptyState
                      icon={ShieldCheck}
                      title="No recent errors"
                      description="All HTTP, WebSocket, live feed, and AI services are healthy."
                    />
                  ) : (
                    <ul className="space-y-2 max-h-64 overflow-y-auto text-xs pr-1">
                      {recentErrors.map((errItem) => (
                        <li key={errItem.id} className="rounded-xl border border-kb-danger/35 bg-kb-danger/10 p-3 space-y-1">
                          <div className="flex items-center justify-between font-mono text-kb-danger gap-2">
                            <span className="font-semibold">{errItem.scope} · {errItem.code}</span>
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
