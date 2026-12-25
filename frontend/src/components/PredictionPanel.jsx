import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  Flame,
  Lock,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Unlock,
} from 'lucide-react';
import Card from './Card';
import Button from './Button';
import StatusBadge from './StatusBadge';
import LoadingSpinner from './LoadingSpinner';
import ErrorState from './ErrorState';
import { useAuth } from '../context/AuthContext';
import { fetchPredictionWindow, submitPrediction } from '../services/api';

const BUCKETS = [
  {
    value: '0-5',
    label: '0–5 Runs',
    hint: 'Tight & disciplined over',
    icon: Shield,
    accent: 'text-sky-300',
    activeBorder: 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/30',
  },
  {
    value: '6-10',
    label: '6–10 Runs',
    hint: 'Balanced scoring over',
    icon: TrendingUp,
    accent: 'text-kb-primary',
    activeBorder: 'border-kb-primary bg-kb-primary/15 ring-1 ring-kb-primary/35',
  },
  {
    value: '11+',
    label: '11+ Runs',
    hint: 'Explosive big over',
    icon: Flame,
    accent: 'text-kb-gold',
    activeBorder: 'border-kb-gold bg-kb-gold/15 ring-1 ring-kb-gold/30',
  },
];

const STATUS_BADGE = {
  pending: { status: 'live', label: 'OPEN' },
  locked: { status: 'gold', label: 'LOCKED' },
  scored: { status: 'planned', label: 'SCORED' },
};

export function PredictionPanel({ match, lastEvent }) {
  const { isAuthenticated, user } = useAuth();
  const matchId = match?.matchId;

  const [windowData, setWindowData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadWindow = useCallback(async () => {
    if (!matchId) return;
    try {
      const data = await fetchPredictionWindow(matchId);
      setWindowData(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load prediction window.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    loadWindow();
  }, [loadWindow, match?.innings, match?.legalBalls, isAuthenticated]);

  // React immediately to live WS lock/settlement events (zero polling!)
  useEffect(() => {
    if (!lastEvent) return;
    if (
      lastEvent.type === 'prediction_locked' ||
      lastEvent.type === 'prediction_settled'
    ) {
      loadWindow();
    }
  }, [lastEvent, loadWindow]);

  const upcomingOver = windowData?.upcomingOver;
  const currentOver = windowData?.currentOver;
  const innings = windowData?.innings ?? match?.innings ?? 1;
  const myPredictions = windowData?.myPredictions || [];

  const existingUpcomingPrediction = myPredictions.find(
    (p) => p.innings === innings && p.over === upcomingOver
  );

  const handleSubmit = async () => {
    if (!matchId || !upcomingOver) return;
    setError('');
    setFeedback('');
    setSubmitting(true);
    try {
      await submitPrediction(matchId, {
        innings,
        over: upcomingOver,
        bucket: selectedBucket,
      });
      setJustSubmitted(true);
      setFeedback(`Prediction locked in: ${selectedBucket} runs for Over ${upcomingOver}.`);
      setTimeout(() => setJustSubmitted(false), 1200);
      await loadWindow();
    } catch (err) {
      setError(err.message || 'Failed to submit prediction.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!matchId) return null;

  const ballsInCurrentOver = (match?.legalBalls || 0) % 6;
  const ballsLeftInOver = 6 - ballsInCurrentOver;

  return (
    <section aria-labelledby="predictions-heading" className="space-y-5">
      {/* Scoring rules header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="predictions-heading"
            className="font-display text-lg font-bold text-kb-text flex items-center gap-2"
          >
            <Target className="h-5 w-5 text-kb-primary" aria-hidden="true" />
            Next-Over Call
          </h2>
          <p className="mt-0.5 text-xs text-kb-secondary">
            Count actual over runs including wides, no-balls, byes, and leg-byes.
          </p>
        </div>
        {isAuthenticated && user?.role === 'fan' && windowData && (
          <div className="inline-flex items-center gap-2 rounded-full border border-kb-primary/35 bg-kb-primary/10 px-3.5 py-1.5 text-xs font-semibold text-kb-primary tabular-nums">
            <Award className="h-4 w-4" aria-hidden="true" />
            My Match Points: {windowData.totalPoints || 0}
          </div>
        )}
      </div>

      {/* Scoring Rules Breakdown */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-kb-primary/25 bg-kb-primary/8 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="text-xs font-medium text-kb-secondary">Exact Bucket</span>
          <span className="font-display text-sm font-extrabold text-kb-primary tabular-nums">
            +10 pts
          </span>
        </div>
        <div className="rounded-xl border border-kb-gold/25 bg-kb-gold/8 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="text-xs font-medium text-kb-secondary">Adjacent Bucket</span>
          <span className="font-display text-sm font-extrabold text-kb-gold tabular-nums">
            +3 pts
          </span>
        </div>
        <div className="rounded-xl border border-kb-border bg-kb-card px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <span className="text-xs font-medium text-kb-secondary">Other Outcome</span>
          <span className="font-display text-sm font-extrabold text-kb-secondary tabular-nums">
            0 pts
          </span>
        </div>
      </div>

      {loading ? (
        <Card>
          <LoadingSpinner label="Loading prediction window..." />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Current Over Status */}
          <Card className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                  Current Over
                </p>
                <StatusBadge
                  status={windowData?.currentOverStarted ? 'gold' : 'live'}
                  label={windowData?.currentOverStarted ? 'LOCKED' : 'PRE-OVER'}
                />
              </div>

              <div className="flex items-baseline gap-2">
                <p className="font-display text-4xl font-extrabold text-kb-text tabular-nums">
                  {currentOver || 1}
                </p>
                <span className="text-xs font-medium uppercase tracking-wider text-kb-secondary">
                  Innings {innings}
                </span>
              </div>

              <div className="rounded-xl border border-kb-border bg-kb-surface/60 p-3 flex items-center justify-between">
                <span className="text-xs text-kb-secondary">Runs so far</span>
                <span className="font-display text-xl font-extrabold text-kb-primary tabular-nums">
                  {windowData?.currentOverRuns ?? 0}
                </span>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-kb-border">
              <div className="flex items-center gap-2 text-xs text-kb-secondary">
                {windowData?.currentOverStarted ? (
                  <>
                    <Lock className="h-3.5 w-3.5 text-kb-gold shrink-0" aria-hidden="true" />
                    <span>
                      In progress —{' '}
                      <strong className="text-kb-text tabular-nums">
                        {ballsLeftInOver}
                      </strong>{' '}
                      legal ball{ballsLeftInOver === 1 ? '' : 's'} left in this over.
                    </span>
                  </>
                ) : (
                  <>
                    <Unlock className="h-3.5 w-3.5 text-kb-primary shrink-0" aria-hidden="true" />
                    <span>Waiting for first delivery — picks remain open.</span>
                  </>
                )}
              </div>
              {/* Legal balls progress bar for current over */}
              <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className={`h-1.5 rounded-full transition-colors ${
                      idx < ballsInCurrentOver ? 'bg-kb-primary' : 'bg-kb-surface'
                    }`}
                  />
                ))}
              </div>
            </div>
          </Card>

          {/* Upcoming Over Submission Card */}
          <Card
            className={`lg:col-span-2 flex flex-col justify-between space-y-5 transition-all ${
              justSubmitted ? 'ring-2 ring-kb-primary/60' : ''
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                  Upcoming Over Target
                </p>
                <p className="mt-1 font-display text-xl font-bold text-kb-text">
                  {upcomingOver
                    ? `Innings ${innings} · Over ${upcomingOver}`
                    : 'Final over in progress'}
                </p>
              </div>
              <StatusBadge
                status={
                  existingUpcomingPrediction
                    ? STATUS_BADGE[existingUpcomingPrediction.status]?.status
                    : upcomingOver
                      ? 'live'
                      : 'planned'
                }
                label={
                  existingUpcomingPrediction
                    ? `PICKED · ${existingUpcomingPrediction.status.toUpperCase()}`
                    : upcomingOver
                      ? 'OPEN FOR PICKS'
                      : 'WINDOW CLOSED'
                }
              />
            </div>

            {error && <ErrorState title="Prediction error" message={error} />}
            {feedback && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-kb-primary/40 bg-kb-primary/10 px-3.5 py-2.5 text-xs font-medium text-kb-primary animate-fade-up"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{feedback}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {BUCKETS.map((bucket) => {
                const Icon = bucket.icon;
                const isSelected =
                  (existingUpcomingPrediction?.bucket || selectedBucket) === bucket.value;
                const isDisabled =
                  !upcomingOver ||
                  Boolean(existingUpcomingPrediction) ||
                  !isAuthenticated ||
                  user?.role !== 'fan';

                return (
                  <button
                    key={bucket.value}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setSelectedBucket(bucket.value)}
                    aria-pressed={isSelected}
                    className={`group relative rounded-2xl border p-4 text-left transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-kb-primary disabled:opacity-65 disabled:cursor-not-allowed ${
                      isSelected
                        ? bucket.activeBorder
                        : 'border-kb-border bg-kb-surface/40 hover:border-kb-border-hover hover:bg-kb-surface/80'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl bg-kb-bg/70 border border-kb-border ${bucket.accent}`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {isSelected && (
                        <CheckCircle2
                          className={`h-4 w-4 ${bucket.accent}`}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <p className="font-display text-2xl font-extrabold text-kb-text tabular-nums">
                      {bucket.value}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-kb-secondary">
                      {bucket.hint}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-kb-border">
              {!isAuthenticated ? (
                <p className="text-xs text-kb-secondary">
                  <Link to="/login" className="font-semibold text-kb-primary hover:underline">
                    Sign in
                  </Link>{' '}
                  as a fan to lock in your next-over prediction.
                </p>
              ) : user?.role !== 'fan' ? (
                <p className="text-xs text-kb-gold">
                  Admin accounts monitor matches — only fan accounts can submit predictions.
                </p>
              ) : existingUpcomingPrediction ? (
                <p className="inline-flex items-center gap-1.5 text-xs text-kb-primary font-medium">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Your pick:{' '}
                  <strong className="font-bold">{existingUpcomingPrediction.bucket}</strong> runs
                  (locks automatically when Over {upcomingOver} begins).
                </p>
              ) : (
                <p className="text-xs text-kb-secondary">
                  One prediction per fan per innings per over. Locks on the first delivery.
                </p>
              )}

              {isAuthenticated && user?.role === 'fan' && upcomingOver && !existingUpcomingPrediction && (
                <Button onClick={handleSubmit} disabled={submitting} size="md">
                  {submitting ? 'Locking in...' : `Lock "${selectedBucket}" Pick`}
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Results & History */}
      {isAuthenticated && user?.role === 'fan' && myPredictions.length > 0 && (
        <Card className="p-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-kb-border">
            <h3 className="font-display text-sm font-bold text-kb-text">
              Your Predictions &amp; Results
            </h3>
            <span className="text-xs text-kb-secondary tabular-nums">
              {myPredictions.length} total pick{myPredictions.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                <tr>
                  <th scope="col" className="px-5 py-3">Over</th>
                  <th scope="col" className="px-5 py-3">Your Pick</th>
                  <th scope="col" className="px-5 py-3">Status</th>
                  <th scope="col" className="px-5 py-3">Actual Runs</th>
                  <th scope="col" className="px-5 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-kb-border/60">
                {myPredictions.slice(0, 10).map((pred) => {
                  const badge = STATUS_BADGE[pred.status] || STATUS_BADGE.pending;
                  return (
                    <tr key={pred.id} className="hover:bg-kb-surface/30 transition-colors">
                      <td className="px-5 py-3 font-mono text-xs text-kb-text tabular-nums">
                        Inn {pred.innings} · Ov {pred.over}
                      </td>
                      <td className="px-5 py-3 font-display font-bold text-kb-text">
                        {pred.bucket}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={badge.status} label={badge.label} />
                      </td>
                      <td className="px-5 py-3 text-kb-secondary tabular-nums">
                        {pred.status === 'scored'
                          ? `${pred.actualRuns} runs (${pred.actualBucket})`
                          : '—'}
                      </td>
                      <td className="px-5 py-3 text-right font-display font-extrabold tabular-nums">
                        {pred.status === 'scored' ? (
                          <span
                            className={
                              pred.pointsAwarded === 10
                                ? 'text-kb-primary'
                                : pred.pointsAwarded === 3
                                  ? 'text-kb-gold'
                                  : 'text-kb-secondary'
                            }
                          >
                            +{pred.pointsAwarded} pts
                          </span>
                        ) : (
                          <span className="text-kb-secondary">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </section>
  );
}

export default PredictionPanel;
