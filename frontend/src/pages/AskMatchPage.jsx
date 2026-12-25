import AskMatchPanel from '../components/AskMatchPanel';
import StatusBadge from '../components/StatusBadge';
import { useMatchStream } from '../context/MatchStreamContext';

export function AskMatchPage() {
  const { match, wsStatus, lastSeq } = useMatchStream();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-kb-text">Ask the Match</h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Ask natural-language questions grounded strictly in verified MongoDB match statistics.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'online' : 'loading'}
          label={wsStatus === 'live' ? `DATA SEQ #${lastSeq}` : 'SYNCING'}
        />
      </div>

      <AskMatchPanel matchId={match?.matchId || 'demo'} />
    </div>
  );
}

export default AskMatchPage;
