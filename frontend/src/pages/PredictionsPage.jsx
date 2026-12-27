import { Target } from 'lucide-react';
import Card from '../components/Card';
import StatusBadge from '../components/StatusBadge';

export function PredictionsPage() {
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
        </div>
        <StatusBadge status="planned" label="PAUSED" />
      </div>

      <Card className="p-8 text-center space-y-3">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-kb-border bg-kb-surface text-kb-secondary">
          <Target className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="font-display text-lg font-bold text-kb-text">
          Predictions Disabled for Real-Data Mode
        </h2>
        <p className="mx-auto max-w-xl text-sm text-kb-secondary leading-relaxed">
          Simulated matches have been completely removed. Because SportScore&apos;s free API provides periodic score updates rather than verified ball-by-ball over settlement events, predictions are paused so fake results are never generated.
        </p>
      </Card>
    </div>
  );
}

export default PredictionsPage;
