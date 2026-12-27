import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  Radio,
  RefreshCw,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMatchStream } from '../context/MatchStreamContext';
import {
  fetchMyPredictionsApi,
  fetchPredictionWindow,
  submitPredictionApi,
} from '../services/api';

function TeamLogo({ src, name }) {
  const [failed, setFailed] = useState(false);
  const initials = String(name || 'TM')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-kb-border bg-kb-surface font-display text-[11px] font-bold text-kb-text"
      >
        {initials}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-8 w-8 shrink-0 rounded-lg border border-kb-border bg-kb-bg object-contain p-0.5"
    />
  );
}

function CountdownTimer({ deadlineAt, status, serverOffsetMs = 0 }) {
  const [now, setNow] = useState(() => Date.now() + serverOffsetMs);

  useEffect(() => {
    if (status !== 'open') return undefined;
    setNow(Date.now() + serverOffsetMs);
    const t = setInterval(() => setNow(Date.now() + serverOffsetMs), 1000);
    return () => clearInterval(t);
  }, [status, serverOffsetMs]);

  if (status !== 'open' || !deadlineAt) return null;

  const remainingMs = Math.max(0, new Date(deadlineAt).getTime() - now);
  const totalSec = Math.floor(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
        totalSec <= 30
          ? 'border-kb-danger/45 bg-kb-danger/15 text-kb-danger'
          : 'border-kb-gold/40 bg-kb-gold/10 text-kb-gold'
      }`}
    >
      <Clock className="h-3 w-3" aria-hidden="true" />
      {totalSec === 0
        ? 'LOCKING'
        : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`}
    </span>
  );
}

const getStatusBadge = (round) => {
  if (!round.enabled) return { status: 'planned', label: 'NEEDS BALL-BY-BALL' };
  if (round.status === 'settled') return { status: 'online', label: 'SETTLED' };
  if (round.status === 'locked') return { status: 'gold', label: 'LOCKED' };
  if (round.status === 'unverified') return { status: 'planned', label: 'AWAITING DATA' };
  return { status: 'live', label: 'OPEN' };
};

export function PredictionsPage() {
  const { isAuthenticated } = useAuth();
  const { pushToast } = useToast();
  const {
    matches,
    selectedSlug,
    setSelectedSlug,
    loading: streamLoading,
    lastEvent,
    wsStatus,
  } = useMatchStream();

  const [searchParams, setSearchParams] = useSearchParams();
  const queryMatch = searchParams.get('match') || '';

  const activeSlug = queryMatch || selectedSlug || matches[0]?.slug || '';
  const activeMatch = matches.find((m) => m.slug === activeSlug) || null;

  useEffect(() => {
    if (queryMatch && queryMatch !== selectedSlug) {
      setSelectedSlug(queryMatch);
    }
  }, [queryMatch, selectedSlug, setSelectedSlug]);

  const [windowData, setWindowData] = useState(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [history, setHistory] = useState([]);
  const [totalPoints, setTotalPoints] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submittingKey, setSubmittingKey] = useState('');
  const [error, setError] = useState('');

  const loadRounds = useCallback(async (slug) => {
    if (!slug) {
      setWindowData(null);
      return;
    }
    setLoading(true);
    try {
      const [winRes, histRes] = await Promise.all([
        fetchPredictionWindow(slug),
        isAuthenticated ? fetchMyPredictionsApi(slug) : Promise.resolve(null),
      ]);
      setWindowData(winRes);
      if (winRes?.serverTime) {
        const srvMs = new Date(winRes.serverTime).getTime();
        if (Number.isFinite(srvMs)) {
          setServerOffsetMs(srvMs - Date.now());
        }
      }
      if (histRes) {
        setHistory(histRes.predictions || []);
        setTotalPoints(histRes.totalPoints || 0);
      }
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load live prediction rounds.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadRounds(activeSlug);
  }, [activeSlug, loadRounds]);

  // Real-time WebSocket participation, lock & settlement updates
  useEffect(() => {
    if (!lastEvent || lastEvent.matchId !== activeSlug) return;

    if (lastEvent.type === 'prediction_participation_updated') {
      setWindowData((prev) => {
        if (!prev?.rounds) return prev;
        return {
          ...prev,
          rounds: prev.rounds.map((r) =>
            r.roundKey === lastEvent.roundKey
              ? {
                  ...r,
                  totalParticipants: lastEvent.totalParticipants,
                  breakdown: lastEvent.breakdown,
                }
              : r
          ),
        };
      });
      return;
    }

    if (
      lastEvent.type === 'prediction_locked' ||
      lastEvent.type === 'prediction_settled'
    ) {
      loadRounds(activeSlug);
    }
  }, [lastEvent, activeSlug, loadRounds]);

  const handlePick = async (round, option) => {
    if (!isAuthenticated) {
      pushToast({
        tone: 'warning',
        title: 'Sign in required',
        message: 'Log in to submit your live cricket prediction.',
      });
      return;
    }

    setSubmittingKey(`${round.roundKey}:${option}`);
    try {
      const res = await submitPredictionApi(activeSlug, {
        roundKey: round.roundKey,
        option,
      });

      setWindowData((prev) => {
        if (!prev?.rounds) return prev;
        return {
          ...prev,
          rounds: prev.rounds.map((r) =>
            r.roundKey === round.roundKey
              ? {
                  ...res.round,
                  userPrediction: {
                    option: res.prediction.option,
                    status: res.prediction.status,
                    outcome: res.prediction.outcome,
                    pointsAwarded: res.prediction.pointsAwarded,
                    updatedAt: res.prediction.updatedAt,
                  },
                }
              : r
          ),
        };
      });

      pushToast({
        tone: 'success',
        title: 'Prediction Saved',
        message: `Your pick "${option}" is live for ${round.title}.`,
      });

      const histRes = await fetchMyPredictionsApi(activeSlug);
      setHistory(histRes.predictions || []);
      setTotalPoints(histRes.totalPoints || 0);
    } catch (err) {
      pushToast({
        tone: err.status === 409 ? 'warning' : 'error',
        title: err.status === 409 ? 'Round Locked' : 'Prediction Error',
        message: err.message || 'Could not submit prediction.',
      });
      if (err.status === 409) {
        loadRounds(activeSlug);
      }
    } finally {
      setSubmittingKey('');
    }
  };

  const rounds = windowData?.rounds || [];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
            Real-Time Gaming
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Live Match Predictions
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Pick outcomes on genuine live matches. Exact <strong>+10 pts</strong> · Adjacent <strong>+3 pts</strong> · Miss <strong>0 pts</strong>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            status={wsStatus === 'live' ? 'live' : 'loading'}
            label={wsStatus === 'live' ? 'WS LIVE' : 'SYNCING'}
          />
          {isAuthenticated && (
            <Link to="/leaderboard">
              <Button variant="gold" size="sm">
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                {totalPoints} pts
              </Button>
            </Link>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadRounds(activeSlug)}
            disabled={loading || !activeSlug}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Live Match Selector */}
      {!streamLoading && matches.length === 0 && (
        <EmptyState
          icon={Target}
          title="No live cricket matches currently."
          description="Predictions open automatically as soon as a real live cricket match is active on SportScore."
        />
      )}

      {matches.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Select live match for predictions">
          {matches.map((m) => {
            const selected = m.slug === activeSlug;
            return (
              <button
                key={m.slug}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setSelectedSlug(m.slug);
                  setSearchParams({ match: m.slug }, { replace: true });
                }}
                className={`text-left rounded-2xl border p-4 transition-all ${
                  selected
                    ? 'border-kb-primary bg-kb-primary/10 shadow-soft'
                    : 'border-kb-border bg-kb-card hover:border-kb-primary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-kb-secondary">
                    {m.competition || 'Live Cricket'}
                  </span>
                  <StatusBadge status="live" label={selected ? 'ACTIVE' : 'LIVE'} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <TeamLogo src={m.homeLogo} name={m.home} />
                      <span className="truncate text-xs font-bold text-kb-text">{m.home}</span>
                    </span>
                    <span className="font-display text-xs font-extrabold text-kb-text tabular-nums">{m.homeScore || '—'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <TeamLogo src={m.awayLogo} name={m.away} />
                      <span className="truncate text-xs font-bold text-kb-text">{m.away}</span>
                    </span>
                    <span className="font-display text-xs font-extrabold text-kb-text tabular-nums">{m.awayScore || '—'}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Match Scoreboard */}
      {activeMatch && (
        <Card className="p-4 sm:p-5 border-kb-primary/35 bg-kb-surface/50 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-kb-primary" aria-hidden="true" />
              <p className="font-display text-lg font-extrabold text-kb-text">
                {activeMatch.home} {activeMatch.homeScore || '—'} vs {activeMatch.away} {activeMatch.awayScore || '—'}
              </p>
            </div>
            <p className="text-xs text-kb-secondary">
              {activeMatch.competition || 'Live Cricket'} · {activeMatch.statusText || 'LIVE'}
              {activeMatch.currentRunRate !== null && activeMatch.currentRunRate !== undefined
                ? ` · CRR ${Number(activeMatch.currentRunRate).toFixed(2)}`
                : ''}
            </p>
          </div>
          {!isAuthenticated && (
            <Link to="/login">
              <Button size="sm">Sign In to Predict</Button>
            </Link>
          )}
        </Card>
      )}

      {/* Honest Provider Capability Notice */}
      {windowData?.capabilityNote && (
        <div className="flex items-start gap-2.5 rounded-xl border border-kb-border bg-kb-card px-4 py-3 text-xs text-kb-secondary">
          <Info className="h-4 w-4 shrink-0 text-kb-primary mt-0.5" aria-hidden="true" />
          <p>{windowData.capabilityNote}</p>
        </div>
      )}

      {loading && (
        <Card><LoadingSpinner label="Loading live prediction rounds..." /></Card>
      )}

      {!loading && error && (
        <ErrorState title="Predictions unavailable" message={error} onRetry={() => loadRounds(activeSlug)} />
      )}

      {/* Interactive Prediction Cards */}
      {!loading && !error && rounds.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-2">
          {rounds.map((round) => {
            const badge = getStatusBadge(round);
            const isOpen = round.enabled && round.status === 'open';
            const userPick = round.userPrediction?.option || null;

            return (
              <Card key={round.roundKey} className="p-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-bold text-kb-text">
                        {round.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-kb-secondary leading-relaxed">
                        {round.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <CountdownTimer
                        deadlineAt={round.deadlineAt}
                        status={round.status}
                        serverOffsetMs={serverOffsetMs}
                      />
                      <StatusBadge status={badge.status} label={badge.label} />
                    </div>
                  </div>

                  {/* Option Bars */}
                  <div className="space-y-2.5">
                    {(round.breakdown || []).map((item) => {
                      const isMyPick = userPick === item.option;
                      const isWinner = round.winningOption === item.option;
                      const busy = submittingKey === `${round.roundKey}:${item.option}`;

                      return (
                        <button
                          key={item.option}
                          type="button"
                          disabled={!isOpen || Boolean(submittingKey)}
                          onClick={() => handlePick(round, item.option)}
                          className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-all disabled:cursor-not-allowed ${
                            isWinner
                              ? 'border-kb-primary bg-kb-primary/15'
                              : isMyPick
                                ? 'border-[#10D6A0] bg-[#10D6A0]/10'
                                : 'border-kb-border bg-kb-bg/60 hover:border-kb-primary/50'
                          }`}
                        >
                          {/* Live percentage bar */}
                          <div
                            aria-hidden="true"
                            style={{ width: `${item.percentage}%` }}
                            className={`absolute inset-y-0 left-0 transition-all duration-500 ${
                              isWinner
                                ? 'bg-kb-primary/25'
                                : isMyPick
                                  ? 'bg-[#10D6A0]/20'
                                  : 'bg-kb-surface/80'
                            }`}
                          />

                          <div className="relative flex items-center justify-between gap-2 text-xs sm:text-sm">
                            <span className="flex items-center gap-2 font-bold text-kb-text">
                              {item.option}
                              {isMyPick && (
                                <span className="inline-flex items-center gap-1 rounded bg-[#10D6A0]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#10D6A0]">
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  Your Pick
                                </span>
                              )}
                              {isWinner && (
                                <span className="rounded bg-kb-primary px-1.5 py-0.5 text-[10px] font-bold text-kb-on-primary">
                                  Result
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-xs text-kb-secondary tabular-nums">
                              {busy ? 'Saving...' : `${item.count} · ${item.percentage}%`}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Card Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-kb-border/60 pt-3 text-[11px] text-kb-secondary">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Users className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
                    {round.totalParticipants} participant{round.totalParticipants === 1 ? '' : 's'}
                  </span>
                  {round.status === 'settled' && round.userPrediction?.pointsAwarded != null ? (
                    <span className="font-bold text-kb-primary">
                      Earned +{round.userPrediction.pointsAwarded} pts ({round.userPrediction.outcome})
                    </span>
                  ) : round.settlementNote ? (
                    <span className="inline-flex items-center gap-1 text-kb-gold">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      {round.settlementNote}
                    </span>
                  ) : !isOpen && round.enabled ? (
                    <span className="inline-flex items-center gap-1 text-kb-gold">
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {round.lockReason || 'Submissions closed'}
                    </span>
                  ) : (
                    <span>Change pick anytime before lock</span>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* User Prediction History */}
      {isAuthenticated && (
        <Card className="p-0 overflow-hidden">
          <div className="px-5 py-4 border-b border-kb-border flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-kb-text">
              Your Recent Predictions
            </h2>
            <span className="font-mono text-xs font-bold text-kb-primary tabular-nums">
              Total: {totalPoints} pts
            </span>
          </div>
          {history.length === 0 ? (
            <div className="p-6 text-center text-xs text-kb-secondary">
              You haven&apos;t submitted a prediction for this match yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs sm:text-sm">
                <thead className="border-b border-kb-border bg-kb-surface/40 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                  <tr>
                    <th scope="col" className="px-5 py-2.5">Round</th>
                    <th scope="col" className="px-3 py-2.5">Your Pick</th>
                    <th scope="col" className="px-3 py-2.5">Result</th>
                    <th scope="col" className="px-3 py-2.5">Status</th>
                    <th scope="col" className="px-5 py-2.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-kb-border/60">
                  {history.map((p) => (
                    <tr key={p.id} className="hover:bg-kb-surface/25">
                      <td className="px-5 py-2.5 font-medium text-kb-text">
                        {p.type.replaceAll('_', ' ')} (Inn {p.innings}{p.over ? ` · Ov ${p.over}` : ''})
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#10D6A0]">{p.option}</td>
                      <td className="px-3 py-2.5 font-mono text-kb-secondary">
                        {p.winningOption ? `${p.winningOption} (${p.actualValue})` : '—'}
                      </td>
                      <td className="px-3 py-2.5 uppercase text-[11px] font-semibold text-kb-secondary">
                        {p.status}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono font-bold tabular-nums text-kb-primary">
                        {p.pointsAwarded !== null ? `+${p.pointsAwarded}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export default PredictionsPage;
