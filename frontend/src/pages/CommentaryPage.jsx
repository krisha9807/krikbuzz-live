import { useMemo, useState } from 'react';
import { Mic, Sparkles } from 'lucide-react';
import Card from '../components/Card';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { CardListSkeleton } from '../components/Skeleton';
import { BallBadge } from '../components/BroadcastUI';
import { useMatchStream } from '../context/MatchStreamContext';

const FILTERS = [
  { id: 'all', label: 'All Balls' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'boundaries', label: 'Boundaries (4/6)' },
  { id: 'extras', label: 'Extras' },
];

const describeDeliveryFact = (ball) => {
  if (ball.wicket) return `WICKET · ${ball.wicketType || 'Out'}`;
  if (ball.extraType === 'wide') return `Wide · ${ball.extraRuns} extra run${ball.extraRuns === 1 ? '' : 's'}`;
  if (ball.extraType === 'no_ball') return `No-ball · ${ball.totalRuns} total run${ball.totalRuns === 1 ? '' : 's'}`;
  if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    return `${ball.extraType.replace('_', '-')} · ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}`;
  }
  if (ball.batterRuns === 6) return 'Maximum! 6 runs';
  if (ball.batterRuns === 4) return 'Boundary! 4 runs';
  if (ball.batterRuns === 0) return 'Dot ball · 0 runs';
  return `${ball.batterRuns} run${ball.batterRuns === 1 ? '' : 's'}`;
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
          <h1 className="text-2xl sm:text-3xl font-extrabold text-kb-text">
            Commentary Timeline
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Fact-based delivery log clearly separated from asynchronous Gemini AI commentary.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'live' : 'loading'}
          label={wsStatus === 'live' ? `LIVE · #${lastSeq}` : 'SYNCING'}
        />
      </div>

      {/* Filter Pills */}
      <div role="group" aria-label="Filter commentary" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${
              filter === f.id
                ? 'border-kb-primary bg-kb-primary text-kb-on-primary'
                : 'border-kb-border bg-kb-card text-kb-secondary hover:text-kb-text hover:border-kb-primary/40'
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
          icon={Mic}
          title="No matching commentary lines"
          description={
            filter === 'all'
              ? 'Deliveries will stream here as soon as the backend simulator records them.'
              : 'No balls match the selected filter yet.'
          }
        />
      ) : (
        <div className="relative space-y-4 sm:pl-6 before:hidden sm:before:block before:absolute before:left-[11px] before:top-4 before:bottom-4 before:w-px before:bg-kb-border">
          {filteredBalls.map((ball) => {
            const isAI = ball.commentaryStatus === 'ready';
            return (
              <div key={ball.seq} className="relative">
                <span
                  aria-hidden="true"
                  className={`hidden sm:block absolute -left-[22px] top-6 h-2.5 w-2.5 rounded-full border-2 border-kb-bg ${
                    ball.wicket
                      ? 'bg-kb-danger'
                      : ball.batterRuns === 6
                        ? 'bg-kb-primary'
                        : ball.batterRuns === 4
                          ? 'bg-kb-gold'
                          : 'bg-kb-border'
                  }`}
                />
                <Card className="p-4 sm:p-5 space-y-3">
                  {/* Normal Delivery Fact Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <BallBadge ball={ball} size="lg" />
                      <div>
                        <p className="text-sm font-bold text-kb-text">
                          Over {ball.oversDisplay} — {ball.bowler} to {ball.batter}
                        </p>
                        <p className="text-xs text-kb-secondary">
                          {describeDeliveryFact(ball)} · Score{' '}
                          <span className="font-mono font-semibold text-kb-text">
                            {ball.scoreAfter?.currentScore}/{ball.scoreAfter?.wickets}
                          </span>{' '}
                          · Seq #{ball.seq}
                        </p>
                      </div>
                    </div>
                    <StatusBadge
                      status={isAI ? 'online' : ball.commentaryStatus === 'fallback' ? 'planned' : 'loading'}
                      label={isAI ? 'AI COMMENTARY' : ball.commentaryStatus === 'fallback' ? 'STANDARD CALL' : (ball.commentaryStatus || 'PENDING').toUpperCase()}
                    />
                  </div>

                  {/* Separated AI / Standard Commentary Callout */}
                  <div
                    className={`rounded-xl border px-4 py-3 text-sm leading-relaxed flex items-start gap-2.5 ${
                      isAI
                        ? 'border-kb-primary/30 bg-kb-primary/10 text-kb-text'
                        : 'border-kb-border bg-kb-surface/50 text-kb-secondary'
                    }`}
                  >
                    {isAI ? (
                      <Sparkles className="h-4 w-4 text-kb-primary shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <Mic className="h-4 w-4 text-kb-secondary shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <p>{ball.commentary || 'Generating live AI commentary...'}</p>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default CommentaryPage;
