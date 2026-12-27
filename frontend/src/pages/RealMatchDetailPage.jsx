import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ExternalLink,
  Info,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { fetchRealCricketMatchDetail } from '../services/api';

function DetailLogo({ src, name }) {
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
        className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-kb-border bg-kb-surface text-sm font-bold text-kb-text"
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-xl border border-kb-border bg-kb-bg object-contain p-1"
    />
  );
}

const formatInnings = (innings = []) => {
  if (!Array.isArray(innings) || innings.length === 0) return '';
  return innings
    .map((inn) => {
      const score =
        inn.runs !== null && inn.wickets !== null
          ? `${inn.runs}/${inn.wickets}`
          : '';
      const ov = inn.overs ? `(${inn.overs} ov)` : '';
      return `${score} ${ov}`.trim();
    })
    .filter(Boolean)
    .join(' · ');
};

export function RealMatchDetailPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadDetail = useCallback(
    async (manual = false) => {
      if (!slug) return;
      if (manual) setRefreshing(true);
      else setLoading(true);
      try {
        const result = await fetchRealCricketMatchDetail(slug);
        setData(result);
        setError('');
      } catch (err) {
        setError(err.message || 'Unable to load match details from SportScore.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    loadDetail(false);
  }, [loadDetail]);

  const match = data?.match;
  const inningsList = match?.scorecard?.innings || [];

  const normalizedStatus = String(match?.status || '').toLowerCase();
  const statusBadge =
    normalizedStatus === 'live' ||
    normalizedStatus === 'inprogress' ||
    normalizedStatus === 'in_progress'
      ? { status: 'live', label: match?.statusText || 'LIVE' }
      : normalizedStatus === 'finished' ||
          normalizedStatus === 'ended' ||
          normalizedStatus === 'completed'
        ? { status: 'planned', label: match?.statusText || 'FINISHED' }
        : normalizedStatus === 'notstarted' ||
            normalizedStatus === 'upcoming' ||
            normalizedStatus === 'scheduled'
          ? { status: 'gold', label: match?.statusText || 'UPCOMING' }
          : {
              status: 'planned',
              label: match?.statusText || match?.status?.toUpperCase() || 'MATCH',
            };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/">
          <Button variant="ghost" size="sm">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Home
          </Button>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={data?.attributionUrl || 'https://sportscore.com'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-kb-border bg-kb-surface px-2.5 py-1 text-[11px] font-medium text-kb-secondary hover:text-kb-primary transition-colors"
          >
            Powered by SportScore
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadDetail(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>
      </div>

      {loading && (
        <Card>
          <LoadingSpinner label="Loading match details from SportScore..." />
        </Card>
      )}

      {!loading && error && !match && (
        <ErrorState
          title="Match details unavailable"
          message={error}
          onRetry={() => loadDetail(false)}
        />
      )}

      {!loading && data?.warning && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-4 py-2.5 text-xs text-kb-gold"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{data.warning}</span>
        </div>
      )}

      {match && (
        <>
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-kb-secondary">
                {match.competition || 'Cricket Match'}
                {match.country ? ` · ${match.country}` : ''}
              </p>
              <StatusBadge status={statusBadge.status} label={statusBadge.label} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-kb-border bg-kb-surface/50 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <DetailLogo src={match.homeLogo} name={match.home} />
                  <div className="min-w-0">
                    <p
                      className={`truncate font-display text-lg font-bold ${
                        match.winner === 'home' ? 'text-kb-primary' : 'text-kb-text'
                      }`}
                    >
                      {match.home}
                    </p>
                    <p className="text-xs text-kb-secondary tabular-nums">
                      {formatInnings(match.homeInnings) || '—'}
                    </p>
                  </div>
                </div>
                <p className="font-display text-2xl font-extrabold text-kb-text tabular-nums shrink-0">
                  {match.homeScore || '—'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-kb-border bg-kb-surface/50 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <DetailLogo src={match.awayLogo} name={match.away} />
                  <div className="min-w-0">
                    <p
                      className={`truncate font-display text-lg font-bold ${
                        match.winner === 'away' ? 'text-kb-primary' : 'text-kb-text'
                      }`}
                    >
                      {match.away}
                    </p>
                    <p className="text-xs text-kb-secondary tabular-nums">
                      {formatInnings(match.awayInnings) || '—'}
                    </p>
                  </div>
                </div>
                <p className="font-display text-2xl font-extrabold text-kb-text tabular-nums shrink-0">
                  {match.awayScore || '—'}
                </p>
              </div>
            </div>

            {match.resultText && (
              <p className="rounded-xl border border-kb-primary/35 bg-kb-primary/10 px-4 py-2.5 text-sm font-semibold text-kb-primary">
                {match.resultText}
              </p>
            )}

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-kb-secondary border-t border-kb-border pt-4">
              {match.venue && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
                  {match.venue}
                  {match.venueCity ? `, ${match.venueCity}` : ''}
                </span>
              )}
              {match.time && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Calendar className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
                  {new Date(match.time).toLocaleString()}
                </span>
              )}
            </div>
          </Card>

          {/* Explicit ball-by-ball disclaimer (never fabricate missing data) */}
          {!match.ballByBallAvailable && (
            <div className="flex items-start gap-2.5 rounded-xl border border-kb-border bg-kb-card px-4 py-3 text-xs text-kb-secondary">
              <Info className="h-4 w-4 shrink-0 text-kb-primary mt-0.5" aria-hidden="true" />
              <p>
                Ball-by-ball commentary is not provided by SportScore for this match. Showing verified match details and scorecard data only.
              </p>
            </div>
          )}

          {/* Scorecard */}
          {inningsList.length === 0 ? (
            <EmptyState
              title="Scorecard not available yet"
              description="SportScore has not published inning-by-inning batting and bowling tables for this match yet."
            />
          ) : (
            <div className="space-y-5">
              {inningsList.map((inn) => (
                <Card key={inn.inning} className="p-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-kb-border bg-kb-surface/40">
                    <h2 className="font-display text-base font-bold text-kb-text">
                      Innings {inn.inning} Scorecard
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-kb-secondary tabular-nums">
                      {inn.battingRuns !== null && (
                        <span className="font-semibold text-kb-text">
                          Runs: {inn.battingRuns}
                        </span>
                      )}
                      {inn.extras !== null && <span>Extras: {inn.extras}</span>}
                      {inn.battingBalls !== null && <span>Balls: {inn.battingBalls}</span>}
                    </div>
                  </div>

                  {inn.batting?.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[540px] text-left text-sm">
                        <thead className="border-b border-kb-border bg-kb-bg/50 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                          <tr>
                            <th scope="col" className="px-5 py-2.5">Batter</th>
                            <th scope="col" className="px-5 py-2.5">Dismissal</th>
                            <th scope="col" className="px-3 py-2.5 text-right">R</th>
                            <th scope="col" className="px-3 py-2.5 text-right">B</th>
                            <th scope="col" className="px-3 py-2.5 text-right">4s</th>
                            <th scope="col" className="px-3 py-2.5 text-right">6s</th>
                            <th scope="col" className="px-5 py-2.5 text-right">SR</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-kb-border/60">
                          {inn.batting.map((b, i) => (
                            <tr key={`${b.name}-${i}`} className="hover:bg-kb-surface/25">
                              <td className="px-5 py-2.5 font-medium text-kb-text">
                                {b.name}
                                {!b.out && (
                                  <span className="ml-1.5 text-[10px] font-bold text-kb-primary">
                                    *
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-2.5 text-xs text-kb-secondary">
                                {b.dismissal || (b.out ? 'out' : 'not out')}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-kb-text tabular-nums">
                                {b.runs ?? '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">
                                {b.balls ?? '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">
                                {b.fours ?? '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">
                                {b.sixes ?? '—'}
                              </td>
                              <td className="px-5 py-2.5 text-right text-kb-secondary tabular-nums">
                                {b.strikeRate ?? '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {inn.bowling?.length > 0 && (
                    <div className="overflow-x-auto border-t border-kb-border">
                      <table className="w-full min-w-[480px] text-left text-sm">
                        <thead className="border-b border-kb-border bg-kb-bg/50 text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                          <tr>
                            <th scope="col" className="px-5 py-2.5">Bowler</th>
                            <th scope="col" className="px-3 py-2.5 text-right">O</th>
                            <th scope="col" className="px-3 py-2.5 text-right">M</th>
                            <th scope="col" className="px-3 py-2.5 text-right">R</th>
                            <th scope="col" className="px-3 py-2.5 text-right">W</th>
                            <th scope="col" className="px-5 py-2.5 text-right">Econ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-kb-border/60">
                          {inn.bowling.map((bw, i) => (
                            <tr key={`${bw.name}-${i}`} className="hover:bg-kb-surface/25">
                              <td className="px-5 py-2.5 font-medium text-kb-text">
                                {bw.name}
                              </td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">
                                {bw.overs ?? '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">
                                {bw.maidens ?? '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">
                                {bw.runs ?? '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-kb-primary tabular-nums">
                                {bw.wickets ?? '—'}
                              </td>
                              <td className="px-5 py-2.5 text-right text-kb-secondary tabular-nums">
                                {bw.economy ?? '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default RealMatchDetailPage;

