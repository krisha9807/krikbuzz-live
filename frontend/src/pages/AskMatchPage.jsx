import { Sparkles } from 'lucide-react';
import AskMatchPanel from '../components/AskMatchPanel';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { useMatchStream } from '../context/MatchStreamContext';

export function AskMatchPage() {
  const { match } = useMatchStream();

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
            Ask questions grounded strictly in verified real live match data from SportScore.
          </p>
        </div>
        <StatusBadge
          status={match ? 'live' : 'planned'}
          label={match ? 'LIVE MATCH SELECTED' : 'NO LIVE MATCH'}
        />
      </div>

      {!match ? (
        <EmptyState
          icon={Sparkles}
          title="No live cricket matches currently."
          description="Not enough verified match data available."
        />
      ) : (
        <AskMatchPanel matchId={match.slug} />
      )}
    </div>
  );
}

export default AskMatchPage;
