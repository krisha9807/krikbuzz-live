import { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import Card from './Card';
import Button from './Button';
import StatusBadge from './StatusBadge';
import LoadingSpinner from './LoadingSpinner';
import ErrorState from './ErrorState';
import EmptyState from './EmptyState';
import { useAuth } from '../context/AuthContext';
import {
  fetchInningsSummaries,
  generateInningsSummaryApi,
} from '../services/api';

export function InningsSummaryPanel({ matchId = 'demo', currentInnings = 1, lastEvent = null }) {
  const { isAdmin } = useAuth();
  const [summaries, setSummaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const loadSummaries = useCallback(async () => {
    if (!matchId) return;
    try {
      const data = await fetchInningsSummaries(matchId);
      setSummaries(data.summaries || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load innings summaries.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    loadSummaries();
  }, [loadSummaries]);

  useEffect(() => {
    if (lastEvent?.type === 'summary_ready') {
      loadSummaries();
    }
  }, [lastEvent, loadSummaries]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      await generateInningsSummaryApi(matchId, currentInnings);
      await loadSummaries();
    } catch (err) {
      setError(err.message || 'Failed to generate innings summary.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section aria-labelledby="innings-summary-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="innings-summary-heading" className="text-xl font-bold text-kb-text">
            Innings Summary &amp; Highlights
          </h2>
          <p className="text-xs text-kb-secondary">
            Three verified highlights anchored directly to persisted MongoDB ball records.
          </p>
        </div>
        {isAdmin && (
          <Button variant="secondary" size="sm" onClick={handleGenerate} disabled={generating}>
            <Sparkles className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
            {generating ? 'Generating...' : `Generate Inn ${currentInnings}`}
          </Button>
        )}
      </div>

      {loading && (
        <Card>
          <LoadingSpinner label="Loading innings summaries..." />
        </Card>
      )}

      {!loading && error && (
        <ErrorState title="Summary error" message={error} onRetry={loadSummaries} />
      )}

      {!loading && !error && summaries.length === 0 && (
        <EmptyState
          icon={Sparkles}
          title="No innings summary yet"
          description="Summaries with three verified highlights generate automatically when an innings completes (or on demand by an admin)."
        />
      )}

      {!loading && summaries.length > 0 && (
        <div className="space-y-4">
          {summaries.map((sum) => (
            <Card key={sum.id || sum.innings} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-kb-border pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-kb-secondary">
                    Innings {sum.innings} · {sum.battingTeam}
                  </p>
                  <p className="mt-0.5 font-display text-2xl font-extrabold text-kb-text tabular-nums">
                    {sum.score}/{sum.wickets}{' '}
                    <span className="text-sm font-normal text-kb-secondary">
                      ({sum.overs} ov · CRR {Number(sum.runRate || 0).toFixed(2)})
                    </span>
                  </p>
                </div>
                <StatusBadge
                  status={sum.aiGenerated ? 'online' : 'planned'}
                  label={sum.aiGenerated ? 'GEMINI SUMMARY' : 'VERIFIED FALLBACK'}
                />
              </div>

              <p className="text-sm text-kb-text/95 leading-relaxed">{sum.summary}</p>

              <div className="grid gap-3 md:grid-cols-3">
                {(sum.highlights || []).map((h, idx) => (
                  <div
                    key={`${h.category}-${idx}`}
                    className="rounded-xl border border-kb-border bg-kb-surface/60 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase text-kb-gold">
                        #{idx + 1} · {h.category}
                      </span>
                      {h.oversRef && (
                        <span className="text-[10px] font-mono text-kb-secondary">
                          {h.oversRef}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-kb-text">{h.title}</h3>
                    <p className="text-xs text-kb-secondary leading-relaxed">{h.detail}</p>
                    {Array.isArray(h.ballSeqs) && h.ballSeqs.length > 0 && (
                      <p className="font-mono text-[10px] text-kb-primary/80">
                        Refs: {h.ballSeqs.map((s) => `#${s}`).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

export default InningsSummaryPanel;
