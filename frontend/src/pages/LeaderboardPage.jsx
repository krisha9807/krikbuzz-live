import { Trophy } from 'lucide-react';
import Card from '../components/Card';
import StatusBadge from '../components/StatusBadge';

export function LeaderboardPage() {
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
        </div>
        <StatusBadge status="planned" label="PAUSED" />
      </div>

      <Card className="p-8 text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-kb-border bg-kb-surface text-kb-secondary">
          <Trophy className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="font-display text-lg font-bold text-kb-text">
          Leaderboard Scoring Paused
        </h2>
        <p className="mx-auto max-w-xl text-sm text-kb-secondary leading-relaxed">
          Leaderboard points depend on verified ball-by-ball over settlements. Since the demo simulator was removed, no fake leaderboard points or rankings are generated.
        </p>
      </Card>
    </div>
  );
}

export default LeaderboardPage;
