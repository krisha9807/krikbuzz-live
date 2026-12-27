import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Clock, Medal, RefreshCw, Target, Trophy } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { UserAvatar } from '../components/BroadcastUI';
import { useAuth } from '../context/AuthContext';
import { useMatchStream } from '../context/MatchStreamContext';
import { fetchLeaderboardApi } from '../services/api';

export function LeaderboardPage() {
  const { user } = useAuth();
  const { matches, selectedSlug, setSelectedSlug, lastEvent, wsStatus } = useMatchStream();
  const [scope, setScope] = useState('global'); // 'global' | <matchSlug>
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBoard = useCallback(async (targetScope) => {
    setLoading(true);
    try {
      const res = await fetchLeaderboardApi(targetScope);
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load leaderboard rankings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoard(scope);
  }, [scope, loadBoard]);

  // Real-time refresh when a round settles over WebSocket
  useEffect(() => {
    if (!lastEvent) return;
    if (
      lastEvent.type === 'leaderboard_updated' ||
      lastEvent.type === 'prediction_settled'
    ) {
      loadBoard(scope);
    }
  }, [lastEvent, scope, loadBoard]);

  const entries = data?.entries || [];
  const top3 = entries.slice(0, 3);
  const me = data?.currentUserPosition || null;
  const pendingCount = data?.pendingPredictionsCount || 0;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-gold">
            Live Rankings
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Prediction Leaderboard
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Rankings calculated strictly from verified, settled real-match predictions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={wsStatus === 'live' ? 'live' : 'loading'}
            label={wsStatus === 'live' ? 'WS LIVE' : 'SYNCING'}
          />
          <select
            aria-label="Leaderboard scope"
            value={scope}
            onChange={(e) => {
              const value = e.target.value;
              setScope(value);
              if (value !== 'global') {
                setSelectedSlug(value);
              }
            }}
            className="rounded-xl border border-kb-border bg-kb-card px-3 py-1.5 text-xs text-kb-text focus:border-kb-primary focus:outline-none"
          >
            <option value="global">All Live Matches (Global)</option>
            {matches.map((m) => (
              <option key={m.slug} value={m.slug}>
                {m.home} vs {m.away}
              </option>
            ))}
            {selectedSlug && !matches.some((m) => m.slug === selectedSlug) && (
              <option value={selectedSlug}>{selectedSlug}</option>
            )}
          </select>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadBoard(scope)}
            disabled={loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* Current User Rank Banner */}
      {me && (
        <Card className="p-4 border-kb-primary/40 bg-kb-primary/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Award className="h-6 w-6 text-kb-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-kb-primary">
                Your Rank
              </p>
              <p className="font-display text-xl font-extrabold text-kb-text">
                #{me.rank} · {me.totalPoints} pts
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-kb-secondary tabular-nums">
            <span>
              Correct: <strong className="text-kb-text">{me.exactCount}</strong>
            </span>
            <span>
              Settled: <strong className="text-kb-text">{me.settledCount}</strong>
            </span>
            <span>
              Accuracy:{' '}
              <strong className="text-[#10D6A0]">{me.accuracyPercentage}%</strong>
            </span>
          </div>
        </Card>
      )}

      {/* Honest awaiting-settlement notice when real predictions exist but haven't settled yet */}
      {!loading && !error && pendingCount > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-kb-gold/35 bg-kb-gold/10 px-4 py-2.5 text-xs text-kb-gold"
        >
          <span className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            {pendingCount} active prediction{pendingCount === 1 ? '' : 's'} awaiting verified SportScore settlement. Points are awarded automatically once the innings or over completes.
          </span>
          <Link
            to={
              scope !== 'global'
                ? `/predictions?match=${encodeURIComponent(scope)}`
                : selectedSlug
                  ? `/predictions?match=${encodeURIComponent(selectedSlug)}`
                  : '/predictions'
            }
            className="font-semibold underline hover:opacity-80"
          >
            View Predictions
          </Link>
        </div>
      )}

      {loading && (
        <Card>
          <LoadingSpinner label="Loading verified rankings..." />
        </Card>
      )}

      {!loading && error && (
        <ErrorState
          title="Leaderboard unavailable"
          message={error}
          onRetry={() => loadBoard(scope)}
        />
      )}

      {!loading && !error && entries.length === 0 && (
        <EmptyState
          icon={Trophy}
          title="No rankings yet. Make your first prediction and earn points!"
          description="Points appear automatically here once your predictions are verified and settled from real live cricket results."
          action={
            <Link
              to={
                scope !== 'global'
                  ? `/predictions?match=${encodeURIComponent(scope)}`
                  : selectedSlug
                    ? `/predictions?match=${encodeURIComponent(selectedSlug)}`
                    : '/predictions'
              }
            >
              <Button size="sm">
                <Target className="h-4 w-4" aria-hidden="true" />
                Make a Prediction
              </Button>
            </Link>
          }
        />
      )}

      {/* Top 3 Podium */}
      {!loading && !error && top3.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {top3.map((entry, idx) => {
            const accents = [
              'border-kb-gold/50 bg-kb-gold/10 text-kb-gold',
              'border-slate-400/40 bg-slate-400/10 text-slate-200',
              'border-amber-700/50 bg-amber-700/10 text-amber-400',
            ];
            return (
              <Card
                key={entry.userId}
                className={`p-5 text-center space-y-2 border ${accents[idx]}`}
              >
                <div className="flex justify-center">
                  <Medal className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="font-mono text-xs font-bold uppercase">
                  Rank #{entry.rank}
                </p>
                <div className="flex justify-center">
                  <UserAvatar name={entry.username} size="md" accent={idx === 0} />
                </div>
                <p className="font-display text-base font-bold text-kb-text truncate">
                  {entry.username}
                </p>
                <p className="font-display text-2xl font-extrabold text-kb-primary tabular-nums">
                  {entry.totalPoints} pts
                </p>
                <p className="text-[11px] text-kb-secondary tabular-nums">
                  {entry.exactCount}/{entry.settledCount} correct · {entry.accuracyPercentage}% accuracy
                </p>
              </Card>
            );
          })}
        </div>
      )}

      {/* Full Rankings Table */}
      {!loading && !error && entries.length > 0 && (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                <tr>
                  <th scope="col" className="px-5 py-3">Rank</th>
                  <th scope="col" className="px-5 py-3">Player</th>
                  <th scope="col" className="px-3 py-3 text-right">Correct</th>
                  <th scope="col" className="px-3 py-3 text-right">Settled</th>
                  <th scope="col" className="px-3 py-3 text-right">Accuracy</th>
                  <th scope="col" className="px-5 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-kb-border/60">
                {entries.map((entry) => {
                  const isMe = user?.id && entry.userId === user.id;
                  return (
                    <tr
                      key={entry.userId}
                      className={
                        isMe ? 'bg-kb-primary/10' : 'hover:bg-kb-surface/25'
                      }
                    >
                      <td className="px-5 py-3 font-mono font-bold text-kb-text">
                        #{entry.rank}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            name={entry.username}
                            size="xs"
                            accent={Boolean(isMe)}
                          />
                          <span className="font-medium text-kb-text">
                            {entry.username}
                          </span>
                          {isMe && (
                            <span className="rounded bg-kb-primary/20 px-1.5 py-0.5 text-[10px] font-bold text-kb-primary">
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-kb-secondary tabular-nums">
                        {entry.exactCount}
                      </td>
                      <td className="px-3 py-3 text-right text-kb-secondary tabular-nums">
                        {entry.settledCount}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[#10D6A0] tabular-nums">
                        {entry.accuracyPercentage}%
                      </td>
                      <td className="px-5 py-3 text-right font-display font-extrabold text-kb-primary tabular-nums">
                        {entry.totalPoints}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export default LeaderboardPage;
