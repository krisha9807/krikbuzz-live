import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Card from './Card';
import Button from './Button';
import StatusBadge from './StatusBadge';
import LoadingSpinner from './LoadingSpinner';
import ErrorState from './ErrorState';
import EmptyState from './EmptyState';
import { useAuth } from '../context/AuthContext';
import { fetchLeaderboard } from '../services/api';

const PODIUM_STYLES = {
  1: 'border-amber-400/50 bg-amber-400/10',
  2: 'border-slate-300/40 bg-slate-300/5',
  3: 'border-amber-700/50 bg-amber-700/10',
};

const RANK_LABELS = {
  1: '1st Place',
  2: '2nd Place',
  3: '3rd Place',
};

export function LeaderboardPanel({ matchId = 'demo', lastEvent = null, compact = false }) {
  const { isAuthenticated, user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLeaderboard = useCallback(async () => {
    if (!matchId) return;
    try {
      const result = await fetchLeaderboard(matchId);
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    loadLeaderboard();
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
        loadLeaderboard();
      }
    }
  }, [lastEvent, loadLeaderboard, matchId, user?.id]);

  const entries = data?.leaderboard || [];
  const topThree = entries.slice(0, 3);
  const myPosition =
    data?.currentUserPosition ||
    (user?.id ? entries.find((e) => e.userId === user.id) : null);

  return (
    <section aria-labelledby="leaderboard-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="leaderboard-heading" className="text-xl font-semibold text-kb-text">
            Live Prediction Leaderboard
          </h2>
          <p className="text-xs text-kb-secondary">
            10 pts exact · 3 pts adjacent · 0 pts miss · Tie-break: correct picks, fewer attempts, earliest score
          </p>
        </div>
        <div className="flex items-center gap-2">
          {data && (
            <StatusBadge
              status="online"
              label={`${data.totalPlayers} Ranked Player${data.totalPlayers === 1 ? '' : 's'}`}
            />
          )}
          <Button variant="secondary" onClick={loadLeaderboard} className="px-3 py-1.5 text-xs">
            Refresh
          </Button>
          {compact && (
            <Link to="/leaderboard">
              <Button variant="ghost" className="px-3 py-1.5 text-xs">
                Full View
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
          onRetry={loadLeaderboard}
        />
      )}

      {!loading && !error && entries.length === 0 && (
        <EmptyState
          title="No scored predictions yet"
          description="Submit a next-over prediction before the over begins. Standings update automatically after each completed over."
        />
      )}

      {!loading && !error && entries.length > 0 && (
        <div className="space-y-4">
          {/* Current User Position */}
          <Card className="bg-kb-bg/70 flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
            {!isAuthenticated ? (
              <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                <p className="text-sm text-kb-secondary">
                  Sign in as a fan to track your live rank and prediction stats.
                </p>
                <Link to="/login">
                  <Button className="px-3.5 py-1.5 text-xs">Sign In</Button>
                </Link>
              </div>
            ) : myPosition ? (
              <>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                    Your Current Position
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold text-kb-text tabular-nums">
                    Rank #{myPosition.rank}{' '}
                    <span className="text-base font-medium text-kb-secondary">
                      · {myPosition.username}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-6 text-sm tabular-nums">
                  <div>
                    <p className="text-xs text-kb-secondary">Total Points</p>
                    <p className="font-bold text-kb-accent">{myPosition.totalPoints}</p>
                  </div>
                  <div>
                    <p className="text-xs text-kb-secondary">Correct</p>
                    <p className="font-semibold text-kb-text">{myPosition.correctPredictions}</p>
                  </div>
                  <div>
                    <p className="text-xs text-kb-secondary">Predictions</p>
                    <p className="font-semibold text-kb-text">{myPosition.totalPredictions}</p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-kb-secondary">
                You are signed in as <span className="text-kb-text font-medium">{user?.name}</span>, but have no scored predictions yet.
              </p>
            )}
          </Card>

          {/* Top 3 Players Podium */}
          <div className="grid gap-3 sm:grid-cols-3">
            {topThree.map((entry) => {
              const isMe = user?.id && entry.userId === user.id;
              return (
                <Card
                  key={entry.userId}
                  className={`p-5 space-y-2 ${PODIUM_STYLES[entry.rank] || ''} ${isMe ? 'ring-1 ring-kb-accent' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-kb-accent">
                      #{entry.rank} · {RANK_LABELS[entry.rank]}
                    </span>
                    {isMe && (
                      <span className="rounded bg-kb-primary/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-kb-accent">
                        You
                      </span>
                    )}
                  </div>
                  <p className="truncate text-lg font-bold text-kb-text">
                    {entry.username}
                  </p>
                  <p className="text-3xl font-extrabold text-kb-text tabular-nums">
                    {entry.totalPoints}
                    <span className="ml-1 text-xs font-medium text-kb-secondary">pts</span>
                  </p>
                  <p className="text-xs text-kb-secondary tabular-nums">
                    {entry.correctPredictions} correct / {entry.totalPredictions} total ({entry.accuracy}%)
                  </p>
                </Card>
              );
            })}
          </div>

          {/* Complete Ranking Table */}
          <Card className="p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b border-kb-border bg-kb-bg/60 text-xs uppercase tracking-wider text-kb-secondary">
                  <tr>
                    <th scope="col" className="px-4 py-3">Rank</th>
                    <th scope="col" className="px-4 py-3">Username</th>
                    <th scope="col" className="px-4 py-3 text-right">Total Points</th>
                    <th scope="col" className="px-4 py-3 text-right">Correct</th>
                    <th scope="col" className="px-4 py-3 text-right">Total</th>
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
                            : 'hover:bg-kb-bg/40 transition-colors'
                        }
                      >
                        <td className="px-4 py-3 font-mono font-bold text-kb-accent tabular-nums">
                          #{entry.rank}
                        </td>
                        <td className="px-4 py-3 font-medium text-kb-text">
                          {entry.username}
                          {isMe && (
                            <span className="ml-2 rounded bg-kb-primary/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-kb-accent">
                              You
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-kb-text tabular-nums">
                          {entry.totalPoints}
                        </td>
                        <td className="px-4 py-3 text-right text-kb-accent tabular-nums">
                          {entry.correctPredictions}
                        </td>
                        <td className="px-4 py-3 text-right text-kb-secondary tabular-nums">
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
