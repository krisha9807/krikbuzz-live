import { useState } from 'react';
import { AlertTriangle, Mic, Sparkles } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import { generateLiveCommentary } from '../services/api';
import { useMatchStream } from '../context/MatchStreamContext';

export function CommentaryPage() {
  const { matches, match, setSelectedSlug } = useMatchStream();
  const [aiResult, setAiResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    if (!match?.slug) return;
    setLoading(true);
    setError('');
    try {
      const res = await generateLiveCommentary(match.slug);
      setAiResult(res);
    } catch (err) {
      setError(err.message || 'AI commentary is temporarily unavailable.');
      setAiResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-kb-text">
            Verified AI Commentary
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Gemini commentary generated strictly from real SportScore live match data.
          </p>
        </div>
        <StatusBadge
          status={match ? 'live' : 'planned'}
          label={match ? 'REAL LIVE DATA' : 'NO LIVE MATCH'}
        />
      </div>

      {!match ? (
        <EmptyState
          icon={Mic}
          title="No live cricket matches currently."
          description="AI commentary requires a real ongoing live match from SportScore."
        />
      ) : (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-kb-secondary font-semibold">
                {match.competition || 'Live Cricket Match'}
              </p>
              <h2 className="font-display text-xl font-bold text-kb-text mt-0.5">
                {match.home} {match.homeScore || '—'} vs {match.away} {match.awayScore || '—'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {matches.length > 1 && (
                <select
                  aria-label="Select live match"
                  value={match.slug}
                  onChange={(e) => {
                    setSelectedSlug(e.target.value);
                    setAiResult(null);
                    setError('');
                  }}
                  className="rounded-xl border border-kb-border bg-kb-bg px-3 py-1.5 text-xs text-kb-text"
                >
                  {matches.map((m) => (
                    <option key={m.slug} value={m.slug}>
                      {m.home} vs {m.away}
                    </option>
                  ))}
                </select>
              )}
              <Button onClick={handleGenerate} disabled={loading}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {loading ? 'Generating...' : 'Generate AI Commentary'}
              </Button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-kb-danger/40 bg-kb-danger/10 px-4 py-3 text-sm text-kb-danger"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {aiResult ? (
            <div className="rounded-2xl border border-kb-primary/35 bg-kb-primary/10 p-5 space-y-2">
              <p className="text-base text-kb-text leading-relaxed">{aiResult.commentary}</p>
              <p className="text-xs font-mono text-kb-secondary">
                {aiResult.insufficientData
                  ? 'Provider data insufficient for detailed commentary.'
                  : `Model: ${aiResult.model} · Grounded on: ${aiResult.groundedOnBallByBall ? 'verified ball-by-ball + scorecard' : 'verified live score & scorecard'}`}
              </p>
            </div>
          ) : (
            <p className="text-xs text-kb-secondary">
              Click <strong>Generate AI Commentary</strong> to request a verified Gemini summary based solely on live provider data. Fake scores, wickets, and commentary are never generated.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}

export default CommentaryPage;
