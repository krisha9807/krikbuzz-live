import { Link } from 'react-router-dom';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { ScoreboardSkeleton, CardListSkeleton } from '../components/Skeleton';
import InningsSummaryPanel from '../components/InningsSummaryPanel';
import { useMatchStream } from '../context/MatchStreamContext';

const chipStyle = (ball) => {
  if (ball.wicket) return 'bg-red-500/20 text-red-300 border-red-500/40';
  if (ball.batterRuns === 6) return 'bg-kb-accent/20 text-kb-accent border-kb-accent/50';
  if (ball.batterRuns === 4) return 'bg-blue-500/20 text-blue-300 border-blue-500/40';
  if (!ball.isLegalDelivery) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  return 'bg-kb-bg text-kb-text border-kb-border';
};

export function LiveMatchPage() {
  const { match, balls, loading, error, wsStatus, wsError, lastSeq, lastEvent, refreshMetadata } =
    useMatchStream();

  const wsBadge =
    wsStatus === 'live'
      ? { status: 'online', label: 'WS LIVE' }
      : wsStatus === 'replaying'
        ? { status: 'loading', label: 'REPLAYING MISSED BALLS' }
        : wsStatus === 'reconnecting' || wsStatus === 'connecting'
          ? { status: 'loading', label: 'RECONNECTING' }
          : { status: 'offline', label: 'DISCONNECTED' };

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <StatusBadge status={wsBadge.status} label={wsBadge.label} />
            {match?.status && <StatusBadge status="online" label={match.status} />}
            {match?.isSimulated && <StatusBadge status="planned" label="DEMO" />}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-kb-text">
            {match ? match.title : 'Live Match Centre'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/predictions">
            <Button>Predict Next Over</Button>
          </Link>
          <Button variant="secondary" onClick={refreshMetadata}>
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
          title="No live match found"
          description="Connect MongoDB and start the backend simulator to stream live deliveries."
        />
      )}

      {match && (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2 space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                    Innings {match.innings} · {battingTeam?.name || match.battingTeam} Batting
                  </p>
                  <p className="mt-1 text-5xl sm:text-6xl font-extrabold tracking-tight text-kb-text tabular-nums">
                    {match.currentScore}
                    <span className="text-kb-accent">/{match.wickets}</span>
                  </p>
                </div>
                <div className="text-left sm:text-right space-y-1">
                  <p className="text-lg font-bold text-kb-text tabular-nums">
                    {match.overs} <span className="text-sm font-normal text-kb-secondary">/ {match.totalOvers}.0 ov</span>
                  </p>
                  <p className="text-sm text-kb-secondary tabular-nums">
                    CRR <span className="text-kb-text font-semibold">{Number(match.runRate || 0).toFixed(2)}</span>
                    {match.target ? ` · Target ${match.target}` : ''}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 border-t border-kb-border pt-4 sm:grid-cols-3 text-sm">
                <div>
                  <p className="text-xs text-kb-secondary">On Strike</p>
                  <p className="mt-0.5 font-semibold text-kb-text">{match.striker || '—'} *</p>
                </div>
                <div>
                  <p className="text-xs text-kb-secondary">Non-Striker</p>
                  <p className="mt-0.5 font-semibold text-kb-text">{match.nonStriker || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-kb-secondary">
                    Bowler ({bowlingTeam?.shortName || 'BOWL'})
                  </p>
                  <p className="mt-0.5 font-semibold text-kb-text">{match.currentBowler || '—'}</p>
                </div>
              </div>

              <div className="border-t border-kb-border pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary mb-2">
                  Current Over ({currentOverNum})
                </p>
                {currentOverBalls.length === 0 ? (
                  <p className="text-xs text-kb-secondary">Waiting for the first ball of over {currentOverNum}.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {currentOverBalls.map((b) => (
                      <span
                        key={b.seq}
                        className={`flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold ${chipStyle(b)}`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            <Card className="space-y-3 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                Match &amp; Stream Info
              </p>
              <div className="flex justify-between">
                <span className="text-kb-secondary">Match ID</span>
                <span className="font-mono text-kb-accent">{match.matchId}</span>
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
                <span className="text-kb-secondary">Extras</span>
                <span className="tabular-nums text-kb-text">{match.extras?.total || 0}</span>
              </div>
              <p className="text-xs text-kb-secondary">
                wd {match.extras?.wides || 0} · nb {match.extras?.noBalls || 0} · b {match.extras?.byes || 0} · lb {match.extras?.legByes || 0}
              </p>
              <div className="flex flex-wrap gap-2 border-t border-kb-border pt-3">
                <Link to="/commentary" className="text-xs font-medium text-kb-accent hover:underline">
                  Commentary →
                </Link>
                <Link to="/chat" className="text-xs font-medium text-kb-accent hover:underline">
                  Fan Chat →
                </Link>
                <Link to="/ask" className="text-xs font-medium text-kb-accent hover:underline">
                  Ask AI →
                </Link>
              </div>
            </Card>
          </div>

          <section aria-labelledby="recent-feed-heading" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 id="recent-feed-heading" className="text-xl font-semibold text-kb-text">
                Recent Balls &amp; AI Commentary
              </h2>
              <Link to="/commentary" className="text-xs font-medium text-kb-accent hover:underline">
                Open full commentary
              </Link>
            </div>

            {loading ? (
              <CardListSkeleton count={6} />
            ) : recentBalls.length === 0 ? (
              <EmptyState
                title="No deliveries yet"
                description="Balls appear in real time over WebSocket as soon as the server records them."
              />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {recentBalls.map((ball) => (
                  <Card key={ball.seq} className="p-4 flex items-start gap-3">
                    <span
                      className={`mt-0.5 flex h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border px-2 text-xs font-bold ${chipStyle(ball)}`}
                    >
                      {ball.label}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-kb-secondary font-mono">
                        <span>
                          #{ball.seq} · Inn {ball.innings} · {ball.oversDisplay}
                        </span>
                        <span className="uppercase text-[10px] text-kb-accent">
                          {ball.commentaryStatus || 'pending'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-kb-text">
                        {ball.bowler} to {ball.batter}
                        <span className="ml-2 text-xs font-normal text-kb-secondary">
                          ({ball.scoreAfter?.currentScore}/{ball.scoreAfter?.wickets})
                        </span>
                      </p>
                      <p className="text-xs text-kb-secondary leading-relaxed">
                        {ball.commentary || 'Generating AI commentary...'}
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
