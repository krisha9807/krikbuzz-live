import AskMatchPanel from '../components/AskMatchPanel';
import StatusBadge from '../components/StatusBadge';
import { useMatchStream } from '../context/MatchStreamContext';

export function AskMatchPage() {
  const { match, wsStatus, lastSeq } = useMatchStream();

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
            Gemini Powered
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Ask the Match
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Ask natural-language cricket questions grounded strictly in verified MongoDB statistics.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'live' : 'loading'}
          label={wsStatus === 'live' ? `DATA SEQ #${lastSeq}` : 'SYNCING'}
        />
      </div>

      <AskMatchPanel matchId={match?.matchId || 'demo'} />
    </div>
  );
}

export default AskMatchPage;
