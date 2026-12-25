import { Link } from 'react-router-dom';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { ScoreboardSkeleton } from '../components/Skeleton';
import { useMatchStream } from '../context/MatchStreamContext';

const FEATURE_CARDS = [
  { to: '/match', title: 'Live Match Centre', desc: 'Full scoreboard, runs, wickets, overs, run rate & over strip.', tag: 'LIVE' },
  { to: '/commentary', title: 'Ball-by-Ball Commentary', desc: 'Filtered stream with live AI commentary and delivery status.', tag: 'AI' },
  { to: '/predictions', title: 'Next-Over Predictions', desc: 'Pick 0–5, 6–10 or 11+ runs before each over locks.', tag: 'GAME' },
  { to: '/leaderboard', title: 'Live Leaderboard', desc: 'Top 3 podium, complete rankings & tie-break stats.', tag: 'RANK' },
  { to: '/chat', title: 'Fan Chat', desc: 'Real-time moderated match room with rate limiting.', tag: 'CHAT' },
  { to: '/ask', title: 'Ask the Match', desc: 'Verified MongoDB stats formatted cleanly by Gemini.', tag: 'Q&A' },
];

export function HomePage() {
  const { match, balls, loading, error, healthStatus, wsStatus, lastSeq, refreshMetadata } =
    useMatchStream();

  const wsBadge =
    wsStatus === 'live'
      ? { status: 'online', label: 'WS LIVE' }
      : wsStatus === 'replaying'
        ? { status: 'loading', label: 'REPLAYING' }
        : wsStatus === 'reconnecting' || wsStatus === 'connecting'
          ? { status: 'loading', label: 'CONNECTING' }
          : { status: 'planned', label: 'IDLE' };

  const battingTeam = match?.teams?.[match.battingTeam];
  const recentBalls = [...balls].reverse().slice(0, 6);

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-kb-border bg-gradient-to-br from-kb-card via-kb-card to-kb-bg p-6 sm:p-8 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                status={healthStatus}
                label={healthStatus === 'online' ? 'API Online' : healthStatus === 'loading' ? 'Checking API' : 'API Offline'}
              />
              {match && <StatusBadge status={wsBadge.status} label={wsBadge.label} />}
              {match?.isSimulated && (
                <StatusBadge status="planned" label="DEMO SIMULATOR" />
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-kb-text">
              Krikbuzz <span className="text-kb-accent">Live</span>
            </h1>
            <p className="max-w-2xl text-sm sm:text-base text-kb-secondary">
              Real-time cricket match centre powered by MongoDB, native WebSockets with sequence replay, next-over predictions, moderated fan chat, and Google Gemini AI.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/match">
              <Button>Open Live Match</Button>
            </Link>
            <Button variant="secondary" onClick={refreshMetadata}>
              Sync Match
            </Button>
          </div>
        </div>

        {loading && <ScoreboardSkeleton />}

        {!loading && error && !match && (
          <ErrorState
            title="Unable to load live match"
            message={error}
            onRetry={refreshMetadata}
          />
        )}

        {!loading && !error && !match && (
          <EmptyState
            title="No match active"
            description="Start the backend server with MongoDB connected to launch the live demo match."
          />
        )}

        {match && (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2 bg-kb-bg/70 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                  {match.title} · Innings {match.innings}
                </p>
                <p className="mt-1 text-4xl sm:text-5xl font-extrabold text-kb-text tabular-nums">
                  {match.currentScore}
                  <span className="text-kb-accent">/{match.wickets}</span>
                </p>
                <p className="mt-1 text-xs text-kb-secondary">
                  {battingTeam?.name || match.battingTeam} Batting · Overs {match.overs} / {match.totalOvers}.0
                </p>
              </div>
              <div className="text-left sm:text-right space-y-1">
                <p className="text-sm font-semibold text-kb-text tabular-nums">
                  CRR {Number(match.runRate || 0).toFixed(2)}
                </p>
                {match.target && (
                  <p className="text-xs text-kb-accent font-medium tabular-nums">
                    Target {match.target}
                  </p>
                )}
                <p className="font-mono text-xs text-kb-secondary">
                  Seq #{Math.max(match.lastSeq || 0, lastSeq)}
                </p>
              </div>
            </Card>

            <Card className="bg-kb-bg/70 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-kb-secondary">
                  Recent Deliveries
                </p>
                <Link to="/commentary" className="text-xs text-kb-accent hover:underline">
                  View all
                </Link>
              </div>
              {recentBalls.length === 0 ? (
                <p className="text-xs text-kb-secondary">Waiting for live deliveries...</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {recentBalls.map((b) => (
                    <span
                      key={b.seq}
                      title={`${b.oversDisplay}: ${b.bowler} to ${b.batter} (${b.label})`}
                      className={`flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-xs font-bold ${
                        b.wicket
                          ? 'bg-red-500/20 text-red-300 border-red-500/40'
                          : b.batterRuns === 6
                            ? 'bg-kb-accent/20 text-kb-accent border-kb-accent/50'
                            : b.batterRuns === 4
                              ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                              : 'bg-kb-card text-kb-text border-kb-border'
                      }`}
                    >
                      {b.label}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </section>

      <section aria-labelledby="explore-heading" className="space-y-4">
        <h2 id="explore-heading" className="text-xl font-semibold text-kb-text">
          Explore Match Centre
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_CARDS.map((item) => (
            <Link key={item.to} to={item.to} className="group focus-visible:rounded-2xl">
              <Card className="h-full transition-colors group-hover:border-kb-accent/60 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-kb-text group-hover:text-kb-accent transition-colors">
                    {item.title}
                  </h3>
                  <span className="rounded-md bg-kb-primary/15 px-2 py-0.5 font-mono text-[10px] font-bold text-kb-accent">
                    {item.tag}
                  </span>
                </div>
                <p className="text-sm text-kb-secondary">{item.desc}</p>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export default HomePage;
