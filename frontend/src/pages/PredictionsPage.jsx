import { Target } from 'lucide-react';
import PredictionPanel from '../components/PredictionPanel';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { ScoreboardSkeleton } from '../components/Skeleton';
import { useMatchStream } from '../context/MatchStreamContext';

export function PredictionsPage() {
  const { match, lastEvent, loading, wsStatus } = useMatchStream();

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
            Fan Predictions
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Next-Over Predictions
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Pick the run bucket before the over begins. Locks and scores update live over WebSocket.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'live' : 'loading'}
          label={wsStatus === 'live' ? 'WS LIVE' : 'CONNECTING'}
        />
      </div>

      {loading ? (
        <ScoreboardSkeleton />
      ) : !match ? (
        <EmptyState
          icon={Target}
          title="No match loaded"
          description="Predictions become available once a live match is active."
        />
      ) : (
        <PredictionPanel match={match} lastEvent={lastEvent} />
      )}
    </div>
  );
}

export default PredictionsPage;
