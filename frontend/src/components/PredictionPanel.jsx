import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Card from './Card';
import Button from './Button';
import StatusBadge from './StatusBadge';
import LoadingSpinner from './LoadingSpinner';
import ErrorState from './ErrorState';
import { useAuth } from '../context/AuthContext';
import { fetchPredictionWindow, submitPrediction } from '../services/api';

const BUCKETS = [
  { value: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { value: '6-10', label: '6–10 runs', hint: 'Balanced over' },
  { value: '11+', label: '11+ runs', hint: 'Big over' },
];

const STATUS_BADGE = {
  pending: { status: 'online', label: 'OPEN' },
  locked: { status: 'loading', label: 'LOCKED' },
  scored: { status: 'planned', label: 'SCORED' },
};

export function PredictionPanel({ match, lastEvent }) {
  const { isAuthenticated, user } = useAuth();
  const matchId = match?.matchId;

  const [windowData, setWindowData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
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
      setFeedback(`Prediction locked in: ${selectedBucket} runs for Over ${upcomingOver}.`);
      await loadWindow();
    } catch (err) {
      setError(err.message || 'Failed to submit prediction.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!matchId) return null;

  return (
    <section aria-labelledby="predictions-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="predictions-heading" className="text-xl font-semibold text-kb-text">
            Next-Over Predictions
          </h2>
          <p className="text-xs text-kb-secondary">
            Exact bucket: <span className="text-kb-accent font-medium">10 pts</span> · Adjacent bucket:{' '}
            <span className="text-kb-text font-medium">3 pts</span> · Other: 0 pts (includes extras)
          </p>
        </div>
        {isAuthenticated && user?.role === 'fan' && windowData && (
          <StatusBadge
            status="online"
            label={`My Match Points: ${windowData.totalPoints || 0}`}
          />
        )}
      </div>

      {loading ? (
        <Card>
          <LoadingSpinner label="Loading prediction window..." />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Current Over Status */}
          <Card className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                Current Over
              </p>
              <StatusBadge
                status={windowData?.currentOverStarted ? 'loading' : 'online'}
                label={windowData?.currentOverStarted ? 'LOCKED' : 'PRE-OVER'}
              />
            </div>
            <p className="text-3xl font-extrabold text-kb-text tabular-nums">
              Over {currentOver || 1}
              <span className="ml-2 text-sm font-normal text-kb-secondary">
                Inn {innings}
              </span>
            </p>
            <p className="text-sm text-kb-secondary tabular-nums">
              Runs so far (incl. extras):{' '}
              <span className="font-semibold text-kb-accent">
                {windowData?.currentOverRuns ?? 0}
              </span>
            </p>
            <p className="text-xs text-kb-secondary">
              {windowData?.currentOverStarted
                ? 'This over has already started — new predictions are locked.'
                : 'Waiting for first delivery — predictions remain open.'}
            </p>
          </Card>

          {/* Upcoming Over Submission Card */}
          <Card className="lg:col-span-2 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                  Upcoming Over Target
                </p>
                <p className="text-lg font-bold text-kb-text">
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
                      ? 'online'
                      : 'planned'
                }
                label={
                  existingUpcomingPrediction
                    ? `SUBMITTED · ${existingUpcomingPrediction.status.toUpperCase()}`
                    : upcomingOver
                      ? 'OPEN FOR PICKS'
                      : 'CLOSED'
                }
              />
            </div>

            {error && <ErrorState title="Prediction error" message={error} />}
            {feedback && (
              <p className="rounded-lg border border-kb-primary/40 bg-kb-primary/10 px-3 py-2 text-xs text-kb-accent">
                {feedback}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              {BUCKETS.map((bucket) => {
                const isSelected =
                  (existingUpcomingPrediction?.bucket || selectedBucket) === bucket.value;
                return (
                  <button
                    key={bucket.value}
                    type="button"
                    disabled={
                      !upcomingOver ||
                      Boolean(existingUpcomingPrediction) ||
                      !isAuthenticated ||
                      user?.role !== 'fan'
                    }
                    onClick={() => setSelectedBucket(bucket.value)}
                    aria-pressed={isSelected}
                    className={`rounded-xl border p-3 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'border-kb-accent bg-kb-primary/20 text-kb-text'
                        : 'border-kb-border bg-kb-bg/60 text-kb-secondary hover:border-kb-accent/60 hover:text-kb-text'
                    }`}
                  >
                    <p className="text-base font-bold">{bucket.value}</p>
                    <p className="text-xs opacity-80">{bucket.hint}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {!isAuthenticated ? (
                <p className="text-xs text-kb-secondary">
                  <Link to="/login" className="font-medium text-kb-accent hover:underline">
                    Sign in
                  </Link>{' '}
                  as a fan to submit next-over predictions.
                </p>
              ) : user?.role !== 'fan' ? (
                <p className="text-xs text-amber-300">
                  Only fan accounts can submit predictions.
                </p>
              ) : existingUpcomingPrediction ? (
                <p className="text-xs text-kb-accent">
                  Your pick: <span className="font-semibold">{existingUpcomingPrediction.bucket}</span> runs
                  (locks automatically when Over {upcomingOver} starts).
                </p>
              ) : (
                <p className="text-xs text-kb-secondary">
                  One prediction per fan per over. Locks on the first delivery.
                </p>
              )}

              {isAuthenticated && user?.role === 'fan' && upcomingOver && !existingUpcomingPrediction && (
                <Button onClick={handleSubmit} disabled={submitting}>
                  {submitting ? 'Submitting...' : `Submit "${selectedBucket}"`}
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Results & History */}
      {isAuthenticated && user?.role === 'fan' && myPredictions.length > 0 && (
        <Card className="space-y-3">
          <h3 className="text-sm font-semibold text-kb-text">Your Predictions &amp; Results</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-kb-border text-xs uppercase text-kb-secondary">
                <tr>
                  <th scope="col" className="py-2 pr-4">Over</th>
                  <th scope="col" className="py-2 pr-4">Pick</th>
                  <th scope="col" className="py-2 pr-4">Status</th>
                  <th scope="col" className="py-2 pr-4">Actual</th>
                  <th scope="col" className="py-2">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-kb-border/60">
                {myPredictions.slice(0, 8).map((pred) => {
                  const badge = STATUS_BADGE[pred.status] || STATUS_BADGE.pending;
                  return (
                    <tr key={pred.id}>
                      <td className="py-2.5 pr-4 font-mono text-xs text-kb-text">
                        Inn {pred.innings} · Ov {pred.over}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold text-kb-text">
                        {pred.bucket}
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge status={badge.status} label={badge.label} />
                      </td>
                      <td className="py-2.5 pr-4 text-kb-secondary tabular-nums">
                        {pred.status === 'scored'
                          ? `${pred.actualRuns} (${pred.actualBucket})`
                          : '—'}
                      </td>
                      <td className="py-2.5 font-bold tabular-nums">
                        {pred.status === 'scored' ? (
                          <span
                            className={
                              pred.pointsAwarded === 10
                                ? 'text-kb-accent'
                                : pred.pointsAwarded === 3
                                  ? 'text-amber-300'
                                  : 'text-kb-secondary'
                            }
                          >
                            +{pred.pointsAwarded} pts
                          </span>
                        ) : (
                          '—'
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
