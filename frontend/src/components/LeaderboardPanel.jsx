import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Crown, Medal, RefreshCw, Trophy } from 'lucide-react';
import Card from './Card';
import Button from './Button';
import StatusBadge from './StatusBadge';
import LoadingSpinner from './LoadingSpinner';
import ErrorState from './ErrorState';
import EmptyState from './EmptyState';
import { UserAvatar } from './BroadcastUI';
import { useAuth } from '../context/AuthContext';
import { fetchLeaderboard } from '../services/api';

const PODIUM_CONFIG = {
  1: {
    card: 'border-kb-gold/50 bg-gradient-to-b from-kb-gold/12 via-kb-card to-kb-card sm:order-2 sm:-translate-y-2',
    badge: 'bg-kb-gold/20 text-kb-gold border-kb-gold/40',
    icon: Crown,
    label: 'Champion',
    accent: 'text-kb-gold',
  },
  2: {
    card: 'border-slate-300/35 bg-gradient-to-b from-slate-300/10 via-kb-card to-kb-card sm:order-1',
    badge: 'bg-slate-300/15 text-slate-200 border-slate-300/30',
    icon: Medal,
    label: 'Runner-Up',
    accent: 'text-slate-200',
  },
  3: {
    card: 'border-amber-600/40 bg-gradient-to-b from-amber-700/12 via-kb-card to-kb-card sm:order-3',
    badge: 'bg-amber-700/20 text-amber-300 border-amber-600/35',
    icon: Trophy,
    label: '3rd Place',
    accent: 'text-amber-300',
  },
};

export function LeaderboardPanel({ matchId = 'demo', lastEvent = null, compact = false }) {
  const { isAuthenticated, user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadLeaderboard = useCallback(async (manual = false) => {
    if (!matchId) return;
    if (manual) setRefreshing(true);
    try {
      const result = await fetchLeaderboard(matchId);
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [matchId]);

  useEffect(() => {
    loadLeaderboard(false);
  }, [loadLeaderboard, isAuthenticated]);

  // Real-time update whenever backend broadcasts leaderboard_updated after over scoring
  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.type === 'leaderboard_updated') {
      if (Array.isArray(lastEvent.leaderboard)) {
        const myPos = user?.id
          ? lastEvent.leaderboard.find((e) => e.userId === user.id) || null
          : null;
        setData({
          matchId,
          totalPlayers: lastEvent.totalPlayers ?? lastEvent.leaderboard.length,
          leaderboard: lastEvent.leaderboard,
          currentUserPosition: myPos,
          updatedAt: lastEvent.timestamp || new Date().toISOString(),
        });
        setError('');
        setLoading(false);
      } else {
        loadLeaderboard(false);
      }
    }
  }, [lastEvent, loadLeaderboard, matchId, user?.id]);

  const entries = data?.leaderboard || [];
  const topThree = entries.slice(0, 3);
  const myPosition =
    data?.currentUserPosition ||
    (user?.id ? entries.find((e) => e.userId === user.id) : null);

  return (
    <section aria-labelledby="leaderboard-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="leaderboard-heading"
            className="font-display text-lg font-bold text-kb-text flex items-center gap-2"
          >
            <Trophy className="h-5 w-5 text-kb-gold" aria-hidden="true" />
            Live Standings
          </h2>
          <p className="mt-0.5 text-xs text-kb-secondary">
            10 pts exact · 3 pts adjacent · Tie-break: correct picks, fewer attempts, earliest score
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <StatusBadge
              status="online"
              label={`${data.totalPlayers} Ranked Fan${data.totalPlayers === 1 ? '' : 's'}`}
            />
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadLeaderboard(true)}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
          {compact && (
            <Link to="/leaderboard">
              <Button variant="ghost" size="sm">
                Full View
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          )}
        </div>
      </div>

      {loading && (
        <Card>
          <LoadingSpinner label="Loading live standings..." />
        </Card>
      )}

      {!loading && error && (
        <ErrorState
          title="Leaderboard unavailable"
          message={error}
          onRetry={() => loadLeaderboard(true)}
        />
      )}

      {!loading && !error && entries.length === 0 && (
        <EmptyState
          icon={Trophy}
          title="No scored predictions yet"
          description="Submit a next-over prediction before the over begins. Standings update automatically over WebSocket after each completed over."
          action={
            <Link to="/predictions">
              <Button size="sm">Make a Prediction</Button>
            </Link>
          }
        />
      )}

      {!loading && !error && entries.length > 0 && (
        <div className="space-y-5">
          {/* Current User Position Banner */}
          <Card className="bg-kb-surface/50 border-kb-border flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
            {!isAuthenticated ? (
              <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                <p className="text-sm text-kb-secondary">
                  Sign in as a fan to track your live rank, points, and prediction accuracy.
                </p>
                <Link to="/login">
                  <Button size="sm">Sign In</Button>
                </Link>
              </div>
            ) : myPosition ? (
              <>
                <div className="flex items-center gap-3.5">
                  <UserAvatar name={myPosition.username} size="md" accent />
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                      Your Current Position
                    </p>
                    <p className="font-display text-2xl font-extrabold text-kb-text tabular-nums">
                      #{myPosition.rank}{' '}
                      <span className="text-sm font-medium text-kb-secondary">
                        · {myPosition.username}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-6 text-sm tabular-nums">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-kb-secondary">Points</p>
                    <p className="font-display text-lg font-extrabold text-kb-primary">
                      {myPosition.totalPoints}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-kb-secondary">Correct</p>
                    <p className="font-display text-lg font-bold text-kb-text">
                      {myPosition.correctPredictions}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-kb-secondary">Total</p>
                    <p className="font-display text-lg font-bold text-kb-text">
                      {myPosition.totalPredictions}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                <p className="text-sm text-kb-secondary">
                  Signed in as <span className="text-kb-text font-semibold">{user?.name}</span> — no scored predictions yet.
                </p>
                <Link to="/predictions">
                  <Button size="sm" variant="secondary">Predict Next Over</Button>
                </Link>
              </div>
            )}
          </Card>

          {/* Top 3 Podium */}
          <div className="grid gap-4 sm:grid-cols-3 pt-2">
            {topThree.map((entry) => {
              const cfg = PODIUM_CONFIG[entry.rank] || PODIUM_CONFIG[3];
              const Icon = cfg.icon;
              const isMe = user?.id && entry.userId === user.id;

              return (
                <Card
                  key={entry.userId}
                  className={`p-5 flex flex-col justify-between gap-4 transition-transform duration-200 ${cfg.card} ${
                    isMe ? 'ring-1 ring-kb-primary' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${cfg.badge}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      #{entry.rank} · {cfg.label}
                    </span>
                    {isMe && (
                      <span className="rounded-full bg-kb-primary/20 px-2 py-0.5 text-[10px] font-bold uppercase text-kb-primary">
                        You
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      name={entry.username}
                      size="md"
                      accent={entry.rank === 1}
                    />
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-bold text-kb-text">
                        {entry.username}
                      </p>
                      <p className="text-xs text-kb-secondary tabular-nums">
                        {entry.correctPredictions}/{entry.totalPredictions} exact · {entry.accuracy}%
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-kb-border/60 flex items-baseline justify-between">
                    <span className="text-xs uppercase tracking-wider text-kb-secondary">
                      Total Points
                    </span>
                    <span className={`font-display text-3xl font-extrabold tabular-nums ${cfg.accent}`}>
                      {entry.totalPoints}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Complete Ranking Table */}
          <Card className="p-0 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-kb-border">
              <h3 className="font-display text-sm font-bold text-kb-text">
                Complete Standings
              </h3>
              {data?.updatedAt && (
                <span className="text-[11px] text-kb-secondary tabular-nums">
                  Updated {new Date(data.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                  <tr>
                    <th scope="col" className="px-5 py-3">Rank</th>
                    <th scope="col" className="px-5 py-3">Fan</th>
                    <th scope="col" className="px-5 py-3 text-right">Points</th>
                    <th scope="col" className="px-5 py-3 text-right">Correct</th>
                    <th scope="col" className="px-5 py-3 text-right">Predictions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-kb-border/60">
                  {entries.map((entry) => {
                    const isMe = user?.id && entry.userId === user.id;
                    return (
                      <tr
                        key={entry.userId}
                        className={
                          isMe
                            ? 'bg-kb-primary/10'
                            : 'hover:bg-kb-surface/35 transition-colors'
                        }
                      >
                        <td className="px-5 py-3 font-mono font-bold tabular-nums">
                          <span
                            className={
                              entry.rank === 1
                                ? 'text-kb-gold'
                                : entry.rank <= 3
                                  ? 'text-kb-primary'
                                  : 'text-kb-secondary'
                            }
                          >
                            #{entry.rank}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar name={entry.username} size="xs" accent={isMe} />
                            <span className="font-medium text-kb-text">
                              {entry.username}
                            </span>
                            {isMe && (
                              <span className="rounded bg-kb-primary/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-kb-primary">
                                You
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right font-display font-extrabold text-kb-text tabular-nums">
                          {entry.totalPoints}
                        </td>
                        <td className="px-5 py-3 text-right font-medium text-kb-primary tabular-nums">
                          {entry.correctPredictions}
                        </td>
                        <td className="px-5 py-3 text-right text-kb-secondary tabular-nums">
                          {entry.totalPredictions}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}

export default LeaderboardPanel;
