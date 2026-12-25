import LeaderboardPanel from '../components/LeaderboardPanel';
import StatusBadge from '../components/StatusBadge';
import { useMatchStream } from '../context/MatchStreamContext';

export function LeaderboardPage() {
  const { match, lastEvent, wsStatus } = useMatchStream();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-kb-text">Match Leaderboard</h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Database-backed standings for the live match, updated over WebSocket after each completed over.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'online' : 'loading'}
          label={wsStatus === 'live' ? 'WS LIVE' : 'CONNECTING'}
        />
      </div>

      <LeaderboardPanel matchId={match?.matchId || 'demo'} lastEvent={lastEvent} />
    </div>
  );
}

export default LeaderboardPage;
