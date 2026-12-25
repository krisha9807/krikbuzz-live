import LeaderboardPanel from '../components/LeaderboardPanel';
import StatusBadge from '../components/StatusBadge';
import { useMatchStream } from '../context/MatchStreamContext';

export function LeaderboardPage() {
  const { match, lastEvent, wsStatus } = useMatchStream();

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-gold">
            Fan Rankings
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Match Leaderboard
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Database-backed standings updated automatically over WebSocket after each completed over.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'live' : 'loading'}
          label={wsStatus === 'live' ? 'WS LIVE' : 'CONNECTING'}
        />
      </div>

      <LeaderboardPanel matchId={match?.matchId || 'demo'} lastEvent={lastEvent} />
    </div>
  );
}

export default LeaderboardPage;
