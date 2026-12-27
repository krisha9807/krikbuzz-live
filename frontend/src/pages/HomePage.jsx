import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ExternalLink,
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
import { ScoreboardSkeleton, CardListSkeleton } from '../components/Skeleton';
import { useMatchStream } from '../context/MatchStreamContext';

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
        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-kb-border bg-kb-surface font-display text-xs font-bold text-kb-text"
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
      className="h-10 w-10 shrink-0 rounded-xl border border-kb-border bg-kb-bg object-contain p-1"
    />
  );
}

const formatInningsLine = (innings = []) => {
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

const QUICK_LINKS = [
  { to: '/match', title: 'Live Match Centre', desc: 'Real live scoreboards, innings, batting & bowling.', icon: Radio, accent: 'text-kb-danger bg-kb-danger/12 border-kb-danger/25' },
  { to: '/commentary', title: 'AI Commentary', desc: 'Gemini insights strictly grounded in real API data.', icon: Mic, accent: 'text-sky-400 bg-sky-400/12 border-sky-400/25' },
  { to: '/chat', title: 'Fan Chat Room', desc: 'AI-moderated real-time match discussion.', icon: MessageSquare, accent: 'text-kb-primary bg-kb-primary/12 border-kb-primary/25' },
  { to: '/ask', title: 'Ask the Match AI', desc: 'Verified Q&A backed strictly by live provider data.', icon: Sparkles, accent: 'text-kb-gold bg-kb-gold/12 border-kb-gold/25' },
  { to: '/predictions', title: 'Live Predictions', desc: 'Predict runs & wickets live with real-time polls.', icon: Target, accent: 'text-kb-primary bg-kb-primary/12 border-kb-primary/25' },
  { to: '/leaderboard', title: 'Leaderboard', desc: 'Live rankings from verified settled predictions.', icon: Trophy, accent: 'text-kb-gold bg-kb-gold/12 border-kb-gold/25' },
];

export function HomePage() {
  const {
    matches,
    match,
    loading,
    refreshing,
    error,
    warning,
    wsStatus,
    attribution,
    attributionUrl,
    refreshMetadata,
  } = useMatchStream();

  const wsBadge =
    wsStatus === 'live'
      ? { status: 'live', label: 'WS CONNECTED' }
      : wsStatus === 'replaying' || wsStatus === 'connecting' || wsStatus === 'reconnecting'
        ? { status: 'loading', label: 'SYNCING' }
        : { status: 'offline', label: 'OFFLINE' };

  return (
    <div className="space-y-8">
      {/* Broadcast Hero */}
      <section className="rounded-3xl border border-kb-border bg-kb-card bg-pitch-grid p-5 sm:p-8 shadow-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={matches.length > 0 ? 'live' : 'planned'}
              label={matches.length > 0 ? `${matches.length} LIVE MATCH${matches.length === 1 ? '' : 'ES'}` : 'LIVE ONLY'}
            />
            <StatusBadge status={wsBadge.status} label={wsBadge.label} />
            <a
              href={attributionUrl || 'https://sportscore.com'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-kb-border bg-kb-surface px-2.5 py-0.5 text-[11px] font-medium text-kb-secondary hover:text-kb-primary transition-colors"
            >
              {attribution || 'Powered by SportScore'}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => refreshMetadata({ manual: true })}
            disabled={refreshing || loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        </div>

        <div className="max-w-4xl mb-6">
          <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.08]">
            <span className="text-white">The Game Is On.</span>{' '}
            <span className="text-[#10D6A0]">Stay in the Moment.</span>
          </h1>
          <p className="mt-3 text-sm sm:text-base text-kb-secondary max-w-2xl leading-relaxed">
            Follow real-time cricket action with verified live scores, match updates and AI-powered insights. No simulated matches. Just real cricket.
          </p>
        </div>

        {warning && (
          <div
            role="status"
            className="mb-5 flex items-center gap-2 rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-4 py-2.5 text-xs text-kb-gold"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{warning}</span>
          </div>
        )}

        {loading && <ScoreboardSkeleton />}

        {!loading && error && (
          <ErrorState
            title="Live cricket data temporarily unavailable."
            message={error}
            onRetry={() => refreshMetadata({ manual: true })}
          />
        )}

        {!loading && !error && !match && (
          <EmptyState
            icon={Radio}
            title="No live cricket matches currently."
            description="Only ongoing matches with status LIVE or IN PROGRESS are displayed. No demo, upcoming, or completed matches are shown."
          />
        )}

        {/* Featured Real Live Match */}
        {!loading && !error && match && (
          <div className="rounded-2xl border border-kb-border bg-kb-surface/50 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-kb-secondary">
                {match.competition || 'Live Cricket Match'}
                {match.country ? ` · ${match.country}` : ''}
                {match.currentInnings ? ` · Innings ${match.currentInnings}` : ''}
              </p>
              <StatusBadge status="live" label={match.statusText || 'LIVE'} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-kb-border bg-kb-bg/60 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <TeamLogo src={match.homeLogo} name={match.home} />
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold text-kb-text">
                      {match.home}
                    </p>
                    <p className="text-xs text-kb-secondary tabular-nums">
                      {formatInningsLine(match.homeInnings) || '—'}
                    </p>
                  </div>
                </div>
                <p className="font-display text-2xl font-extrabold text-kb-text tabular-nums shrink-0">
                  {match.homeScore || '—'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-kb-border bg-kb-bg/60 p-4">
                <div className="flex items-center gap-3 min-w-0">
                  <TeamLogo src={match.awayLogo} name={match.away} />
                  <div className="min-w-0">
                    <p className="truncate font-display text-lg font-bold text-kb-text">
                      {match.away}
                    </p>
                    <p className="text-xs text-kb-secondary tabular-nums">
                      {formatInningsLine(match.awayInnings) || '—'}
                    </p>
                  </div>
                </div>
                <p className="font-display text-2xl font-extrabold text-kb-text tabular-nums shrink-0">
                  {match.awayScore || '—'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-kb-border pt-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-kb-secondary">
                {match.currentRunRate !== null && match.currentRunRate !== undefined && (
                  <span className="rounded-md border border-kb-border bg-kb-bg px-2.5 py-1 text-kb-text">
                    CRR {Number(match.currentRunRate).toFixed(2)}
                  </span>
                )}
                {match.requiredRunRate !== null && match.requiredRunRate !== undefined && (
                  <span className="rounded-md border border-kb-gold/40 bg-kb-gold/10 px-2.5 py-1 text-kb-gold">
                    RRR {Number(match.requiredRunRate).toFixed(2)}
                  </span>
                )}
                {match.target !== null && match.target !== undefined && (
                  <span className="rounded-md border border-kb-primary/35 bg-kb-primary/10 px-2.5 py-1 text-kb-primary">
                    Target {match.target}
                  </span>
                )}
              </div>

              <Link to={`/match/${encodeURIComponent(match.slug)}`}>
                <Button size="md">
                  View Live Details
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* All Currently Live Matches Grid */}
      {matches.length > 0 && (
        <section aria-labelledby="live-list-heading" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 id="live-list-heading" className="text-xl font-bold text-kb-text">
              All Live Cricket Matches ({matches.length})
            </h2>
          </div>

          {loading ? (
            <CardListSkeleton count={4} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {matches.map((m) => (
                <Link
                  key={m.slug}
                  to={`/match/${encodeURIComponent(m.slug)}`}
                  className="block focus-visible:rounded-2xl"
                >
                  <Card hover className="h-full p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                        {m.competition || 'Live Cricket Match'}
                        {m.country ? ` · ${m.country}` : ''}
                      </p>
                      <StatusBadge status="live" label="LIVE" />
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TeamLogo src={m.homeLogo} name={m.home} />
                          <span className="truncate text-sm font-semibold text-kb-text">
                            {m.home}
                          </span>
                        </div>
                        <span className="font-display text-base font-extrabold text-kb-text tabular-nums shrink-0">
                          {m.homeScore || '—'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <TeamLogo src={m.awayLogo} name={m.away} />
                          <span className="truncate text-sm font-semibold text-kb-text">
                            {m.away}
                          </span>
                        </div>
                        <span className="font-display text-base font-extrabold text-kb-text tabular-nums shrink-0">
                          {m.awayScore || '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-kb-border/60 pt-2.5 text-xs text-kb-secondary">
                      <span>
                        {m.statusText || 'In progress'}
                        {m.currentRunRate !== null && m.currentRunRate !== undefined
                          ? ` · CRR ${Number(m.currentRunRate).toFixed(2)}`
                          : ''}
                      </span>
                      <span className="font-semibold text-kb-primary inline-flex items-center gap-1">
                        Open <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Quick Navigation Grid */}
      <section aria-labelledby="explore-heading" className="space-y-4">
        <h2 id="explore-heading" className="text-xl font-bold text-kb-text">
          Explore Krikbuzz Live
        </h2>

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
    </div>
  );
}

export default HomePage;
