import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ExternalLink,
  Info,
  MapPin,
  Radio,
  RefreshCw,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { fetchLiveCricketMatchDetail } from '../services/api';
import { buildWsUrl, useMatchStream } from '../context/MatchStreamContext';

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
        className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-kb-border bg-kb-surface font-display text-sm font-bold text-kb-text"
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
          : inn.runs !== null
            ? `${inn.runs}`
            : '';
      const ov = inn.overs ? `(${inn.overs} ov)` : '';
      return `${score} ${ov}`.trim();
    })
    .filter(Boolean)
    .join(' · ');
};

export function LiveMatchPage() {
  const { slug: routeSlug } = useParams();
  const { matches, selectedSlug, setSelectedSlug, loading: streamLoading, error: streamError } =
    useMatchStream();

  const activeSlug = routeSlug || selectedSlug || matches[0]?.slug || '';

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [wsStatus, setWsStatus] = useState('connecting');
  const [liveBalls, setLiveBalls] = useState([]);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    if (routeSlug && routeSlug !== selectedSlug) {
      setSelectedSlug(routeSlug);
    }
  }, [routeSlug, selectedSlug, setSelectedSlug]);

  const loadDetail = useCallback(
    async (manual = false) => {
      if (!activeSlug) {
        setDetail(null);
        return;
      }
      if (manual) setRefreshing(true);
      else setLoading(true);
      try {
        const result = await fetchLiveCricketMatchDetail(activeSlug);
        setDetail(result);
        setWarning(result.warning || '');
        setError('');
        if (Array.isArray(result.match?.ballByBall) && result.match.ballByBall.length > 0) {
          setLiveBalls(result.match.ballByBall);
        } else {
          setLiveBalls([]);
        }
      } catch (err) {
        setError(err.message || 'Live cricket data temporarily unavailable.');
        setDetail(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeSlug]
  );

  useEffect(() => {
    lastSeqRef.current = 0;
    loadDetail(false);
  }, [loadDetail]);

  // Dedicated WS room for this real live match (periodic provider updates + zero fake balls)
  useEffect(() => {
    if (!activeSlug) return undefined;
    let cancelled = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      socket = new WebSocket(buildWsUrl(activeSlug, lastSeqRef.current));

      socket.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setWsStatus('replaying');
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch (_err) {
          return;
        }
        if (typeof msg.seq === 'number' && msg.seq <= lastSeqRef.current) return;

        if (msg.type === 'match_updated' && msg.match) {
          if (typeof msg.seq === 'number') lastSeqRef.current = msg.seq;
          setDetail(msg);
          setWarning(msg.warning || '');
          setError('');
          return;
        }

        if (msg.type === 'ball' && msg.ball) {
          if (typeof msg.seq === 'number') lastSeqRef.current = msg.seq;
          setLiveBalls((prev) => {
            const key = msg.ball.id ?? msg.ball.seq ?? JSON.stringify(msg.ball);
            if (prev.some((b) => (b.id ?? b.seq ?? JSON.stringify(b)) === key)) {
              return prev;
            }
            return [...prev, msg.ball];
          });
          return;
        }

        if (msg.type === 'replay_complete') {
          setWsStatus('live');
          if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
          }
          return;
        }

        if (msg.type === 'provider_error') {
          setWarning(msg.message || 'Live cricket data temporarily unavailable.');
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        attempt += 1;
        setWsStatus(navigator.onLine ? 'reconnecting' : 'offline');
        const delayMs =
          Math.min(10000, 500 * 2 ** Math.min(attempt, 5)) +
          Math.floor(Math.random() * 250);
        reconnectTimer = setTimeout(connect, delayMs);
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [activeSlug]);

  if (!activeSlug) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-kb-text">Live Match Centre</h1>
        {streamLoading ? (
          <Card><LoadingSpinner label="Checking live cricket matches..." /></Card>
        ) : streamError ? (
          <ErrorState title="Live cricket data temporarily unavailable." message={streamError} />
        ) : (
          <EmptyState
            icon={Radio}
            title="No live cricket matches currently."
            description="Only ongoing matches with status LIVE or IN PROGRESS are shown here."
            action={
              <Link to="/">
                <Button variant="secondary" size="sm">
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back to Home
                </Button>
              </Link>
            }
          />
        )}
      </div>
    );
  }

  const match = detail?.match;
  const inningsList = match?.scorecard?.innings || [];
  const wsBadge =
    wsStatus === 'live'
      ? { status: 'live', label: 'WS CONNECTED' }
      : wsStatus === 'offline'
        ? { status: 'offline', label: 'OFFLINE' }
        : { status: 'loading', label: 'SYNCING' };

  return (
    <div className="space-y-6">
      {/* Header & Live Match Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Live List
            </Button>
          </Link>
          <StatusBadge status={wsBadge.status} label={wsBadge.label} />
          <a
            href={detail?.attributionUrl || 'https://sportscore.com'}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-kb-border bg-kb-surface px-2.5 py-1 text-[11px] font-medium text-kb-secondary hover:text-kb-primary transition-colors"
          >
            {detail?.attribution || 'Powered by SportScore'}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {matches.length > 1 && (
            <select
              aria-label="Select live match"
              value={activeSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="rounded-xl border border-kb-border bg-kb-card px-3 py-1.5 text-xs text-kb-text focus:border-kb-primary focus:outline-none"
            >
              {matches.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.home} vs {m.away}
                </option>
              ))}
            </select>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadDetail(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {loading && (
        <Card>
          <LoadingSpinner label="Loading live match details..." />
        </Card>
      )}

      {!loading && error && !match && (
        <ErrorState
          title="Live cricket data temporarily unavailable."
          message={error}
          onRetry={() => loadDetail(false)}
        />
      )}

      {!loading && warning && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-4 py-2.5 text-xs text-kb-gold"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{warning}</span>
        </div>
      )}

      {match && (
        <>
          {!match.isLive && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-4 py-3 text-xs text-kb-gold"
            >
              <span>This match is no longer live ({match.statusText || match.status}).</span>
              <Link to="/">
                <Button variant="secondary" size="sm">View Live Matches</Button>
              </Link>
            </div>
          )}

          <Card className="p-5 sm:p-7 space-y-5 bg-pitch-grid">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-kb-secondary">
                {match.competition || 'Live Cricket Match'}
                {match.country ? ` · ${match.country}` : ''}
                {match.currentInnings ? ` · Innings ${match.currentInnings}` : ''}
              </p>
              <StatusBadge
                status={match.isLive ? 'live' : 'planned'}
                label={match.isLive ? match.statusText || 'LIVE' : match.statusText || match.status}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-kb-border bg-kb-surface/60 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <TeamLogo src={match.homeLogo} name={match.home} />
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold text-kb-text">{match.home}</p>
                    <p className="text-xs text-kb-secondary tabular-nums">
                      {formatInnings(match.homeInnings) || '—'}
                    </p>
                  </div>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-extrabold text-kb-text tabular-nums shrink-0">
                  {match.homeScore || '—'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-kb-border bg-kb-surface/60 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <TeamLogo src={match.awayLogo} name={match.away} />
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold text-kb-text">{match.away}</p>
                    <p className="text-xs text-kb-secondary tabular-nums">
                      {formatInnings(match.awayInnings) || '—'}
                    </p>
                  </div>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-extrabold text-kb-text tabular-nums shrink-0">
                  {match.awayScore || '—'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
              {match.currentRunRate !== null && match.currentRunRate !== undefined && (
                <span className="rounded-lg border border-kb-border bg-kb-bg px-3 py-1.5 text-kb-text">
                  CRR <strong className="text-kb-primary">{Number(match.currentRunRate).toFixed(2)}</strong>
                </span>
              )}
              {match.requiredRunRate !== null && match.requiredRunRate !== undefined && (
                <span className="rounded-lg border border-kb-gold/40 bg-kb-gold/10 px-3 py-1.5 text-kb-gold">
                  RRR <strong>{Number(match.requiredRunRate).toFixed(2)}</strong>
                </span>
              )}
              {match.target !== null && match.target !== undefined && (
                <span className="rounded-lg border border-kb-primary/35 bg-kb-primary/10 px-3 py-1.5 text-kb-primary">
                  Target <strong>{match.target}</strong>
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-kb-secondary border-t border-kb-border pt-4">
              {match.venue && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
                  {match.venue}{match.venueCity ? `, ${match.venueCity}` : ''}
                </span>
              )}
              {detail?.updated && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Calendar className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
                  Provider updated {new Date(detail.updated).toLocaleString()}
                </span>
              )}
            </div>
          </Card>

          {/* Periodic Update Transparency Notice */}
          <div className="flex items-start gap-2.5 rounded-xl border border-kb-border bg-kb-card px-4 py-3 text-xs text-kb-secondary">
            <Info className="h-4 w-4 shrink-0 text-kb-primary mt-0.5" aria-hidden="true" />
            <p>
              SportScore provides periodic live score updates (every {detail?.pollIntervalSeconds || 60}s), not guaranteed ball-by-ball streaming.
              {!match.ballByBallAvailable && ' Ball-by-ball updates are not supplied by the provider for this match and are never fabricated.'}
            </p>
          </div>

          {/* Real Ball-by-Ball (only when supplied by provider) */}
          {liveBalls.length > 0 && (
            <Card className="p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-kb-text">Recent Ball-by-Ball Updates</h2>
              <ul className="divide-y divide-kb-border/60 text-sm">
                {[...liveBalls].reverse().slice(0, 20).map((b, i) => (
                  <li key={b.id ?? b.seq ?? i} className="py-2 text-kb-text">
                    {typeof b === 'string' ? b : b.commentary || b.text || JSON.stringify(b)}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Batting & Bowling Scorecards */}
          {inningsList.length === 0 ? (
            <EmptyState
              title="Scorecard not available yet"
              description="Not enough verified batting and bowling data from SportScore yet."
            />
          ) : (
            <div className="space-y-5">
              {inningsList.map((inn) => (
                <Card key={inn.inning} className="p-0 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-kb-border bg-kb-surface/40">
                    <h2 className="font-display text-base font-bold text-kb-text">
                      Innings {inn.inning}{inn.team ? ` · ${inn.team}` : ''}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-kb-secondary tabular-nums">
                      {inn.battingRuns !== null && <span className="font-semibold text-kb-text">Runs: {inn.battingRuns}</span>}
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
                                {b.name}{!b.out && <span className="ml-1 text-[10px] font-bold text-kb-primary">*</span>}
                              </td>
                              <td className="px-5 py-2.5 text-xs text-kb-secondary">{b.dismissal || (b.out ? 'out' : 'not out')}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-kb-text tabular-nums">{b.runs ?? '—'}</td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">{b.balls ?? '—'}</td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">{b.fours ?? '—'}</td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">{b.sixes ?? '—'}</td>
                              <td className="px-5 py-2.5 text-right text-kb-secondary tabular-nums">{b.strikeRate ?? '—'}</td>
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
                              <td className="px-5 py-2.5 font-medium text-kb-text">{bw.name}</td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">{bw.overs ?? '—'}</td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">{bw.maidens ?? '—'}</td>
                              <td className="px-3 py-2.5 text-right text-kb-secondary tabular-nums">{bw.runs ?? '—'}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-kb-primary tabular-nums">{bw.wickets ?? '—'}</td>
                              <td className="px-5 py-2.5 text-right text-kb-secondary tabular-nums">{bw.economy ?? '—'}</td>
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

export default LiveMatchPage;
