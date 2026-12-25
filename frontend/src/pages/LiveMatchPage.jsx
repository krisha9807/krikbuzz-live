import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CircleDot,
  Mic,
  Radio,
  RefreshCw,
  Sparkles,
  Target,
  User,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { ScoreboardSkeleton, CardListSkeleton } from '../components/Skeleton';
import { BallBadge, TeamCrest } from '../components/BroadcastUI';
import InningsSummaryPanel from '../components/InningsSummaryPanel';
import { useMatchStream } from '../context/MatchStreamContext';

export function LiveMatchPage() {
  const { match, balls, loading, error, wsStatus, wsError, lastSeq, lastEvent, refreshMetadata } =
    useMatchStream();

  const homeTeam = match?.teams?.home;
  const awayTeam = match?.teams?.away;
  const battingTeam = match?.teams?.[match.battingTeam];
  const bowlingTeam = match?.teams?.[match.bowlingTeam];

  const currentOverNum = match ? Math.floor((match.legalBalls || 0) / 6) + 1 : 1;
  const currentOverBalls = balls.filter(
    (b) =>
      b.innings === match?.innings &&
      b.cycleNumber === match?.cycleNumber &&
      b.overNumber === currentOverNum
  );
  const recentBalls = [...balls].reverse().slice(0, 12);
  const latestBall = recentBalls[0] || null;

  const wsBadge =
    wsStatus === 'live'
      ? { status: 'live', label: `WS LIVE · #${lastSeq}` }
      : wsStatus === 'replaying'
        ? { status: 'loading', label: 'REPLAYING MISSED BALLS' }
        : wsStatus === 'reconnecting' || wsStatus === 'connecting'
          ? { status: 'loading', label: 'RECONNECTING' }
          : { status: 'offline', label: 'DISCONNECTED' };

  const requiredRuns =
    match?.innings === 2 && match?.target
      ? Math.max(0, match.target - match.currentScore)
      : null;
  const ballsRemaining =
    match?.innings === 2 && match?.totalOvers
      ? Math.max(0, match.totalOvers * 6 - (match.legalBalls || 0))
      : null;
  const rrr =
    requiredRuns !== null && ballsRemaining > 0
      ? ((requiredRuns * 6) / ballsRemaining).toFixed(2)
      : null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <StatusBadge status={wsBadge.status} label={wsBadge.label} />
            {match?.status && <StatusBadge status="online" label={match.status} />}
            {match?.isSimulated && <StatusBadge status="planned" label="DEMO" />}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-kb-text">
            {match ? match.title : 'Live Match Centre'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/predictions">
            <Button variant="gold" size="sm">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Predict Over
            </Button>
          </Link>
          <Button variant="secondary" size="sm" onClick={refreshMetadata}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Sync
          </Button>
        </div>
      </div>

      {wsError && (
        <ErrorState
          title="Connection notice"
          message={`${wsError} Automatically reconnecting from seq #${lastSeq}.`}
        />
      )}

      {loading && <ScoreboardSkeleton />}

      {!loading && error && !match && (
        <ErrorState title="Unable to load match" message={error} onRetry={refreshMetadata} />
      )}

      {!loading && !error && !match && (
        <EmptyState
          icon={Radio}
          title="No live match found"
          description="Connect MongoDB and start the backend simulator to stream live deliveries."
        />
      )}

      {match && (
        <>
          {/* Broadcast Main Scoreboard */}
          <section className="rounded-3xl border border-kb-border bg-kb-card bg-pitch-grid p-5 sm:p-8 shadow-card space-y-6">
            {/* Teams Row */}
            <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] items-center">
              <div className="flex items-center gap-3.5">
                <TeamCrest shortName={homeTeam?.shortName} colorHex={homeTeam?.colorHex} size="lg" />
                <div>
                  <p className="font-display text-lg font-bold text-kb-text">{homeTeam?.name || 'Home'}</p>
                  <p className="text-xs font-medium text-kb-secondary">
                    {match.battingTeam === 'home' ? 'Batting · Innings ' + match.innings : 'Bowling'}
                  </p>
                </div>
              </div>

              <div className="text-left md:text-center py-2 md:py-0">
                <p
                  key={`${match.currentScore}-${match.wickets}`}
                  className="font-display text-5xl sm:text-7xl font-extrabold tracking-tight text-kb-text tabular-nums animate-score-pop leading-none"
                >
                  {match.currentScore}
                  <span className="text-kb-primary">/{match.wickets}</span>
                </p>
                <p className="mt-2 text-sm text-kb-secondary tabular-nums">
                  <span className="font-semibold text-kb-text">{match.overs}</span> / {match.totalOvers}.0 ov
                  {' · '}
                  CRR <span className="font-semibold text-kb-text">{Number(match.runRate || 0).toFixed(2)}</span>
                </p>
              </div>

              <div className="flex items-center md:justify-end gap-3.5">
                <div className="md:text-right">
                  <p className="font-display text-lg font-bold text-kb-text">{awayTeam?.name || 'Away'}</p>
                  <p className="text-xs font-medium text-kb-secondary">
                    {match.battingTeam === 'away' ? 'Batting · Innings ' + match.innings : 'Bowling'}
                  </p>
                </div>
                <TeamCrest shortName={awayTeam?.shortName} colorHex={awayTeam?.colorHex} size="lg" />
              </div>
            </div>

            {/* Chase Bar (Innings 2 only) */}
            {requiredRuns !== null && (
              <div className="rounded-xl border border-kb-gold/30 bg-kb-gold/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="font-semibold text-kb-gold">
                  Target {match.target}: {battingTeam?.name} need {requiredRuns} run{requiredRuns === 1 ? '' : 's'} in {ballsRemaining} ball{ballsRemaining === 1 ? '' : 's'}
                </span>
                {rrr && (
                  <span className="font-mono font-bold text-kb-gold tabular-nums">
                    RRR {rrr}
                  </span>
                )}
              </div>
            )}

            {/* Current Batters & Bowler Strip */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-kb-primary/30 bg-kb-surface/70 p-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-kb-primary/15 text-kb-primary shrink-0">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-kb-primary">
                    On Strike *
                  </p>
                  <p className="text-sm font-bold text-kb-text truncate">
                    {match.striker || '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-kb-border bg-kb-surface/50 p-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-kb-card text-kb-secondary border border-kb-border shrink-0">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-kb-secondary">
                    Non-Striker
                  </p>
                  <p className="text-sm font-bold text-kb-text truncate">
                    {match.nonStriker || '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-kb-border bg-kb-surface/50 p-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-kb-gold/15 text-kb-gold shrink-0">
                  <CircleDot className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-kb-gold">
                    Bowler ({bowlingTeam?.shortName || 'BOWL'})
                  </p>
                  <p className="text-sm font-bold text-kb-text truncate">
                    {match.currentBowler || '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Current Over Circular Indicators + Match Stats */}
            <div className="grid gap-4 lg:grid-cols-3 pt-1">
              <div className="lg:col-span-2 rounded-2xl border border-kb-border bg-kb-bg/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-kb-secondary">
                    Current Over · Over {currentOverNum}
                  </p>
                  <span className="font-mono text-[11px] text-kb-secondary">
                    {currentOverBalls.length} deliver{currentOverBalls.length === 1 ? 'y' : 'ies'}
                  </span>
                </div>
                {currentOverBalls.length === 0 ? (
                  <p className="text-xs text-kb-secondary">Waiting for the first delivery of over {currentOverNum}.</p>
                ) : (
                  <div className="flex flex-wrap gap-2.5">
                    {currentOverBalls.map((b) => (
                      <BallBadge key={b.seq} ball={b} size="lg" animate />
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-kb-border bg-kb-bg/60 p-4 space-y-2 text-xs">
                <p className="font-bold uppercase tracking-wider text-kb-secondary mb-2">
                  Telemetry &amp; Extras
                </p>
                <div className="flex justify-between">
                  <span className="text-kb-secondary">Match ID</span>
                  <span className="font-mono text-kb-primary">{match.matchId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-kb-secondary">Last Sequence</span>
                  <span className="font-mono text-kb-text">#{Math.max(match.lastSeq || 0, lastSeq)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-kb-secondary">Legal Balls</span>
                  <span className="tabular-nums text-kb-text">{match.legalBalls}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-kb-secondary">Extras Total</span>
                  <span className="tabular-nums font-semibold text-kb-text">{match.extras?.total || 0}</span>
                </div>
                <p className="text-[11px] text-kb-secondary pt-1 border-t border-kb-border">
                  wd {match.extras?.wides || 0} · nb {match.extras?.noBalls || 0} · b {match.extras?.byes || 0} · lb {match.extras?.legByes || 0}
                </p>
              </div>
            </div>
          </section>

          {/* Latest AI Commentary Highlight */}
          {latestBall && (
            <Card className="border-kb-primary/30 bg-kb-surface/50 flex flex-col sm:flex-row sm:items-center gap-4">
              <BallBadge ball={latestBall} size="lg" animate />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-kb-primary">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Latest Call · {latestBall.oversDisplay}
                  </span>
                  <span className="text-kb-secondary font-mono">
                    {latestBall.bowler} to {latestBall.batter}
                  </span>
                </div>
                <p className="text-sm text-kb-text leading-relaxed">
                  {latestBall.commentary || 'Generating AI commentary line...'}
                </p>
              </div>
              <Link to="/ask" className="shrink-0">
                <Button variant="secondary" size="sm">
                  Ask AI <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </Card>
          )}

          {/* Ball-by-Ball Timeline */}
          <section aria-labelledby="timeline-heading" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 id="timeline-heading" className="text-xl font-bold text-kb-text">
                Ball-by-Ball Timeline
              </h2>
              <Link to="/commentary" className="text-xs font-semibold text-kb-primary hover:underline">
                View full commentary →
              </Link>
            </div>

            {loading ? (
              <CardListSkeleton count={6} />
            ) : recentBalls.length === 0 ? (
              <EmptyState
                icon={Mic}
                title="No deliveries yet"
                description="Balls appear in real time over WebSocket as soon as the server records them."
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {recentBalls.map((ball) => (
                  <Card key={ball.seq} className="p-4 flex items-start gap-3.5 hover:border-kb-border/80">
                    <BallBadge ball={ball} size="md" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-kb-secondary">
                        <span>
                          #{ball.seq} · Inn {ball.innings} · {ball.oversDisplay}
                        </span>
                        <span
                          className={`uppercase font-semibold ${
                            ball.commentaryStatus === 'ready'
                              ? 'text-kb-primary'
                              : 'text-kb-secondary'
                          }`}
                        >
                          {ball.commentaryStatus || 'pending'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-kb-text">
                        {ball.bowler} to {ball.batter}{' '}
                        <span className="text-xs font-normal text-kb-secondary tabular-nums">
                          ({ball.scoreAfter?.currentScore}/{ball.scoreAfter?.wickets})
                        </span>
                      </p>
                      <p className="text-xs text-kb-secondary leading-relaxed">
                        {ball.commentary || 'Generating commentary...'}
                      </p>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <InningsSummaryPanel
            matchId={match.matchId}
            currentInnings={match.innings}
            lastEvent={lastEvent}
          />
        </>
      )}
    </div>
  );
}

export default LiveMatchPage;
