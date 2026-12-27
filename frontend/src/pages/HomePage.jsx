import { Link } from 'react-router-dom';
import {
  ArrowRight,
  MessageSquare,
  Mic,
  Radio,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import ErrorState from '../components/ErrorState';
import EmptyState from '../components/EmptyState';
import { ScoreboardSkeleton } from '../components/Skeleton';
import { BallBadge, TeamCrest } from '../components/BroadcastUI';
import RealCricketMatchesSection from '../components/RealCricketMatchesSection';
import { useMatchStream } from '../context/MatchStreamContext';

const QUICK_LINKS = [
  { to: '/predictions', title: 'Next-Over Predictions', desc: 'Pick 0–5, 6–10 or 11+ before each over locks.', icon: Target, accent: 'text-kb-primary bg-kb-primary/12 border-kb-primary/25' },
  { to: '/leaderboard', title: 'Fan Leaderboard', desc: 'Real-time top 3 podium and ranked standings.', icon: Trophy, accent: 'text-kb-gold bg-kb-gold/12 border-kb-gold/25' },
  { to: '/commentary', title: 'AI Commentary', desc: 'Filtered ball-by-ball stream with Gemini insights.', icon: Mic, accent: 'text-sky-400 bg-sky-400/12 border-sky-400/25' },
  { to: '/chat', title: 'Fan Chat Room', desc: 'AI-moderated real-time match discussion.', icon: MessageSquare, accent: 'text-kb-primary bg-kb-primary/12 border-kb-primary/25' },
  { to: '/ask', title: 'Ask the Match AI', desc: 'Database-grounded stats via text or voice.', icon: Sparkles, accent: 'text-kb-gold bg-kb-gold/12 border-kb-gold/25' },
  { to: '/match', title: 'Live Match Centre', desc: 'Full scoreboard, over strip & summary highlights.', icon: Radio, accent: 'text-kb-danger bg-kb-danger/12 border-kb-danger/25' },
];

export function HomePage() {
  const { match, balls, loading, error, healthStatus, wsStatus, lastSeq, refreshMetadata } =
    useMatchStream();

  const homeTeam = match?.teams?.home;
  const awayTeam = match?.teams?.away;
  const battingTeam = match?.teams?.[match.battingTeam];
  const recentBalls = [...balls].reverse().slice(0, 8);
  const recentActivity = [...balls].reverse().slice(0, 5);

  const wsBadge =
    wsStatus === 'live'
      ? { status: 'live', label: 'WS LIVE' }
      : wsStatus === 'replaying' || wsStatus === 'connecting' || wsStatus === 'reconnecting'
        ? { status: 'loading', label: 'RECONNECTING' }
        : { status: 'offline', label: 'OFFLINE' };

  return (
    <div className="space-y-8">
      {/* Broadcast Hero + Featured Match Card */}
      <section className="rounded-3xl border border-kb-border bg-kb-card bg-pitch-grid p-5 sm:p-8 shadow-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={healthStatus === 'online' ? 'live' : healthStatus === 'loading' ? 'loading' : 'offline'}
              label={match?.status === 'LIVE' ? 'LIVE MATCH' : 'MATCH CENTRE'}
            />
            <StatusBadge status={wsBadge.status} label={wsBadge.label} />
            {match?.isSimulated && <StatusBadge status="planned" label="DEMO SIMULATOR" />}
          </div>
          <Button variant="secondary" size="sm" onClick={refreshMetadata}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Sync
          </Button>
        </div>

        <div className="max-w-3xl mb-6">
          <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-tight text-kb-text leading-[1.1]">
            Every ball, live as it <span className="text-kb-primary">happens</span>.
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-kb-secondary max-w-2xl">
            Stream real persisted deliveries over native WebSockets, call the next over, climb the leaderboard, and ask Gemini grounded questions backed by MongoDB.
          </p>
        </div>

        {loading && <ScoreboardSkeleton />}

        {!loading && error && !match && (
          <ErrorState title="Unable to load live match" message={error} onRetry={refreshMetadata} />
        )}

        {!loading && !error && !match && (
          <EmptyState
            icon={Radio}
            title="No active match yet"
            description="Start the backend with MongoDB connected to launch the live match feed."
          />
        )}

        {match && (
          <div className="rounded-2xl border border-kb-border bg-kb-surface/50 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              {/* Teams & Score */}
              <div className="space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-kb-secondary">
                  {match.title} · Innings {match.innings}
                </p>

                <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                  <div className="flex items-center gap-3">
                    <TeamCrest shortName={homeTeam?.shortName} colorHex={homeTeam?.colorHex} size="lg" />
                    <div>
                      <p className="text-sm font-bold text-kb-text">{homeTeam?.name || 'Home'}</p>
                      <p className="text-xs text-kb-secondary">
                        {match.battingTeam === 'home' ? 'Batting' : 'Bowling'}
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-bold uppercase tracking-widest text-kb-secondary">
                    vs
                  </span>

                  <div className="flex items-center gap-3">
                    <TeamCrest shortName={awayTeam?.shortName} colorHex={awayTeam?.colorHex} size="lg" />
                    <div>
                      <p className="text-sm font-bold text-kb-text">{awayTeam?.name || 'Away'}</p>
                      <p className="text-xs text-kb-secondary">
                        {match.battingTeam === 'away' ? 'Batting' : 'Bowling'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Big Broadcast Score */}
              <div className="flex flex-wrap items-end lg:flex-col lg:items-end gap-4 lg:gap-1">
                <p
                  key={`${match.currentScore}-${match.wickets}`}
                  className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight text-kb-text tabular-nums animate-score-pop"
                >
                  {match.currentScore}
                  <span className="text-kb-primary">/{match.wickets}</span>
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-kb-secondary tabular-nums">
                  <span className="font-semibold text-kb-text">
                    {match.overs} <span className="font-normal text-kb-secondary">/ {match.totalOvers}.0 ov</span>
                  </span>
                  <span>CRR {Number(match.runRate || 0).toFixed(2)}</span>
                  {match.target && (
                    <span className="font-semibold text-kb-gold">Target {match.target}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Recent Ball Strip & CTA */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-kb-border pt-4">
              <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-kb-secondary shrink-0 mr-1">
                  Recent:
                </span>
                {recentBalls.length === 0 ? (
                  <span className="text-xs text-kb-secondary">Waiting for deliveries...</span>
                ) : (
                  recentBalls.map((b) => <BallBadge key={b.seq} ball={b} size="sm" />)
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link to="/match">
                  <Button size="md">
                    Watch Live Centre
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>
                <Link to="/predictions">
                  <Button variant="gold" size="md">
                    Predict
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Real Cricket Matches & Scores (SportScore API) */}
      <RealCricketMatchesSection />

      {/* Quick Navigation Grid */}
      <section aria-labelledby="explore-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="explore-heading" className="text-xl font-bold text-kb-text">
            Explore Krikbuzz Live
          </h2>
          {match && (
            <span className="font-mono text-xs text-kb-secondary">
              Seq #{Math.max(match.lastSeq || 0, lastSeq)}
            </span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {QUICK_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.to} to={item.to} className="group focus-visible:rounded-2xl">
                <Card hover className="h-full flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${item.accent}`}>
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-kb-text group-hover:text-kb-primary transition-colors">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs text-kb-secondary leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-kb-primary">
                    Open <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </span>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Recent Match Activity (100% Real API/WS Data) */}
      {match && (
        <section aria-labelledby="activity-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="activity-heading" className="text-xl font-bold text-kb-text">
              Recent Match Activity
            </h2>
            <Link to="/commentary" className="text-xs font-semibold text-kb-primary hover:underline">
              Full commentary →
            </Link>
          </div>

          {recentActivity.length === 0 ? (
            <EmptyState
              icon={Mic}
              title="No ball activity yet"
              description={`Waiting for ${battingTeam?.name || 'the batting team'} deliveries from the backend.`}
            />
          ) : (
            <Card className="p-0 overflow-hidden divide-y divide-kb-border">
              {recentActivity.map((ball) => (
                <div
                  key={ball.seq}
                  className="flex items-start gap-3.5 p-4 hover:bg-kb-surface/35 transition-colors"
                >
                  <BallBadge ball={ball} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-kb-text">
                        {ball.oversDisplay} · {ball.bowler} to {ball.batter}
                      </p>
                      <span className="font-mono text-[11px] text-kb-secondary tabular-nums">
                        {ball.scoreAfter?.currentScore}/{ball.scoreAfter?.wickets} · #{ball.seq}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-kb-secondary leading-relaxed">
                      {ball.commentary ||
                        (ball.wicket
                          ? `Wicket (${ball.wicketType})!`
                          : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} recorded.`)}
                    </p>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </section>
      )}
    </div>
  );
}

export default HomePage;
