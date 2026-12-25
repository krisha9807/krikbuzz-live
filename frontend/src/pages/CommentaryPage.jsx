import { useMemo, useState } from 'react';
import Card from '../components/Card';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { CardListSkeleton } from '../components/Skeleton';
import { useMatchStream } from '../context/MatchStreamContext';

const FILTERS = [
  { id: 'all', label: 'All Balls' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'boundaries', label: 'Boundaries (4/6)' },
  { id: 'extras', label: 'Extras' },
];

const STATUS_BADGE = {
  ready: { status: 'online', label: 'AI READY' },
  fallback: { status: 'planned', label: 'FALLBACK' },
  processing: { status: 'loading', label: 'GENERATING' },
  pending: { status: 'loading', label: 'PENDING' },
  failed: { status: 'offline', label: 'FAILED' },
};

export function CommentaryPage() {
  const { match, balls, loading, wsStatus, lastSeq } = useMatchStream();
  const [filter, setFilter] = useState('all');

  const filteredBalls = useMemo(() => {
    const ordered = [...balls].reverse();
    if (filter === 'wickets') return ordered.filter((b) => b.wicket);
    if (filter === 'boundaries') {
      return ordered.filter((b) => b.batterRuns === 4 || b.batterRuns === 6);
    }
    if (filter === 'extras') return ordered.filter((b) => b.extraType !== 'none');
    return ordered;
  }, [balls, filter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-kb-text">Ball-by-Ball Commentary</h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Live persisted deliveries with asynchronous Gemini AI commentary updates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            status={wsStatus === 'live' ? 'online' : 'loading'}
            label={wsStatus === 'live' ? `WS LIVE · #${lastSeq}` : 'SYNCING'}
          />
        </div>
      </div>

      <div role="group" aria-label="Filter commentary" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              filter === f.id
                ? 'border-kb-accent bg-kb-primary/20 text-kb-text'
                : 'border-kb-border bg-kb-card text-kb-secondary hover:text-kb-text'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <CardListSkeleton count={6} />
      ) : !match || filteredBalls.length === 0 ? (
        <EmptyState
          title="No matching commentary lines"
          description={
            filter === 'all'
              ? 'Deliveries will stream here as soon as the backend simulator records them.'
              : 'No balls match the selected filter yet.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredBalls.map((ball) => {
            const cBadge = STATUS_BADGE[ball.commentaryStatus] || STATUS_BADGE.pending;
            return (
              <Card key={ball.seq} className="p-4 sm:p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold ${
                        ball.wicket
                          ? 'bg-red-500/20 text-red-300 border-red-500/40'
                          : ball.batterRuns === 6
                            ? 'bg-kb-accent/20 text-kb-accent border-kb-accent/50'
                            : ball.batterRuns === 4
                              ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                              : 'bg-kb-bg text-kb-text border-kb-border'
                      }`}
                    >
                      {ball.label}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-kb-text">
                        {ball.oversDisplay} — {ball.bowler} to {ball.batter}
                      </p>
                      <p className="font-mono text-xs text-kb-secondary">
                        Seq #{ball.seq} · Inn {ball.innings} · Score {ball.scoreAfter?.currentScore}/{ball.scoreAfter?.wickets}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={cBadge.status} label={cBadge.label} />
                </div>
                <p className="text-sm text-kb-text/95 leading-relaxed">
                  {ball.commentary || 'Generating AI commentary line...'}
                </p>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default CommentaryPage;
