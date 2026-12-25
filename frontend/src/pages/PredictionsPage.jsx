import PredictionPanel from '../components/PredictionPanel';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { ScoreboardSkeleton } from '../components/Skeleton';
import { useMatchStream } from '../context/MatchStreamContext';

export function PredictionsPage() {
  const { match, lastEvent, loading, wsStatus } = useMatchStream();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-kb-text">Next-Over Predictions</h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Submit predictions before the over begins. Locks and scores update live over WebSocket.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'online' : 'loading'}
          label={wsStatus === 'live' ? 'WS LIVE' : 'CONNECTING'}
        />
      </div>

      {loading ? (
        <ScoreboardSkeleton />
      ) : !match ? (
        <EmptyState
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
