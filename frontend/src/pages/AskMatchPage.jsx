import { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Radio,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import AskMatchPanel from '../components/AskMatchPanel';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import ErrorState from '../components/ErrorState';
import { CardListSkeleton } from '../components/Skeleton';
import { useMatchStream } from '../context/MatchStreamContext';

function TeamLogo({ src, name, size = 'sm' }) {
  const [failed, setFailed] = useState(false);
  const initials = String(name || 'TM')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const dims = size === 'md' ? 'h-10 w-10 text-xs rounded-xl' : 'h-7 w-7 text-[10px] rounded-lg';

  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex shrink-0 items-center justify-center border border-kb-border bg-kb-surface font-display font-bold text-kb-text ${dims}`}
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
      className={`shrink-0 border border-kb-border bg-kb-bg object-contain p-0.5 ${dims}`}
    />
  );
}

const formatInningsBrief = (innings = []) => {
  if (!Array.isArray(innings) || innings.length === 0) return '';
  const last = innings[innings.length - 1];
  const score =
    last.runs !== null && last.wickets !== null
      ? `${last.runs}/${last.wickets}`
      : last.runs !== null
        ? `${last.runs}`
        : '';
  const ov = last.overs ? `(${last.overs})` : '';
  return `${score} ${ov}`.trim();
};

export function AskMatchPage() {
  const {
    matches,
    selectedSlug,
    setSelectedSlug,
    loading,
    refreshing,
    error,
    attribution,
    attributionUrl,
    refreshMetadata,
  } = useMatchStream();

  // Track the exact slug the user chose so we can show a clear notice if it finishes
  const [chosenSlug, setChosenSlug] = useState('');
  const effectiveSlug = chosenSlug || selectedSlug || matches[0]?.slug || '';
  const activeLiveMatch = matches.find((m) => m.slug === effectiveSlug) || null;
  const matchEnded = Boolean(chosenSlug && !loading && !activeLiveMatch && matches.length > 0);
  const currentMatch = activeLiveMatch || matches[0] || null;

  const handleSelectMatch = (slug) => {
    setChosenSlug(slug);
    setSelectedSlug(slug);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
              Gemini Powered
            </p>
            <a
              href={attributionUrl || 'https://sportscore.com'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-kb-border bg-kb-surface px-2 py-0.5 text-[10px] font-medium text-kb-secondary hover:text-kb-primary transition-colors"
            >
              {attribution || 'Powered by SportScore'}
              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Ask Match AI
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Select any live cricket match below and ask verified questions grounded strictly in real SportScore data.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge
            status={matches.length > 0 ? 'live' : 'planned'}
            label={
              matches.length > 0
                ? `${matches.length} LIVE MATCH${matches.length === 1 ? '' : 'ES'}`
                : 'NO LIVE MATCH'
            }
          />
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
      </div>

      {/* Loading */}
      {loading && <CardListSkeleton count={2} />}

      {/* Provider Error */}
      {!loading && error && matches.length === 0 && (
        <ErrorState
          title="Unable to retrieve live match information."
          message={error}
          onRetry={() => refreshMetadata({ manual: true })}
        />
      )}

      {/* No Live Matches */}
      {!loading && !error && matches.length === 0 && (
        <EmptyState
          icon={Sparkles}
          title="No live matches available currently."
          description="Ask Match AI activates automatically as soon as at least one live cricket match is in progress on SportScore."
        />
      )}

      {/* Match Completed Notice */}
      {matchEnded && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-4 py-3 text-xs text-kb-gold"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            The previously selected match is no longer live (completed or ended). Switched to the latest live match.
          </span>
          {currentMatch && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleSelectMatch(currentMatch.slug)}
            >
              Use {currentMatch.home} vs {currentMatch.away}
            </Button>
          )}
        </div>
      )}

      {/* Dynamic Live Match Selector */}
      {!loading && matches.length > 0 && (
        <section aria-labelledby="select-match-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2
              id="select-match-heading"
              className="text-xs font-bold uppercase tracking-widest text-kb-secondary flex items-center gap-1.5"
            >
              <Radio className="h-3.5 w-3.5 text-kb-primary" aria-hidden="true" />
              Select a Live Match ({matches.length})
            </h2>
          </div>

          <div
            role="radiogroup"
            aria-label="Live matches"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {matches.map((m) => {
              const isSelected = currentMatch?.slug === m.slug;
              return (
                <button
                  key={m.slug}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => handleSelectMatch(m.slug)}
                  className={`text-left rounded-2xl border p-4 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-primary/60 ${
                    isSelected
                      ? 'border-kb-primary bg-kb-primary/10 shadow-soft'
                      : 'border-kb-border bg-kb-card hover:border-kb-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-kb-secondary">
                      {m.competition || 'Live Cricket'}
                    </span>
                    <StatusBadge status="live" label={isSelected ? 'SELECTED' : 'LIVE'} />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <TeamLogo src={m.homeLogo} name={m.home} />
                        <span className="truncate text-xs font-bold text-kb-text">
                          {m.home}
                        </span>
                      </span>
                      <span className="font-display text-xs font-extrabold text-kb-text tabular-nums shrink-0">
                        {m.homeScore || formatInningsBrief(m.homeInnings) || '—'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <TeamLogo src={m.awayLogo} name={m.away} />
                        <span className="truncate text-xs font-bold text-kb-text">
                          {m.away}
                        </span>
                      </span>
                      <span className="font-display text-xs font-extrabold text-kb-text tabular-nums shrink-0">
                        {m.awayScore || formatInningsBrief(m.awayInnings) || '—'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Selected Match Scoreboard Banner */}
      {!loading && currentMatch && (
        <>
          <Card className="p-4 sm:p-5 border-kb-primary/35 bg-kb-surface/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status="live" label={currentMatch.statusText || 'LIVE'} />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-kb-secondary truncate">
                    {currentMatch.competition || 'Live Cricket Match'}
                    {currentMatch.currentInnings
                      ? ` · Innings ${currentMatch.currentInnings}`
                      : ''}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <TeamLogo src={currentMatch.homeLogo} name={currentMatch.home} size="md" />
                    <div>
                      <p className="font-display text-sm font-bold text-kb-text">
                        {currentMatch.home}
                      </p>
                      <p className="font-display text-lg font-extrabold text-kb-primary tabular-nums leading-tight">
                        {currentMatch.homeScore || '—'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-bold uppercase text-kb-secondary">vs</span>
                  <div className="flex items-center gap-2">
                    <TeamLogo src={currentMatch.awayLogo} name={currentMatch.away} size="md" />
                    <div>
                      <p className="font-display text-sm font-bold text-kb-text">
                        {currentMatch.away}
                      </p>
                      <p className="font-display text-lg font-extrabold text-kb-primary tabular-nums leading-tight">
                        {currentMatch.awayScore || '—'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums shrink-0">
                {currentMatch.currentRunRate !== null &&
                  currentMatch.currentRunRate !== undefined && (
                    <span className="rounded-lg border border-kb-border bg-kb-bg px-2.5 py-1 text-kb-text">
                      CRR {Number(currentMatch.currentRunRate).toFixed(2)}
                    </span>
                  )}
                {currentMatch.requiredRunRate !== null &&
                  currentMatch.requiredRunRate !== undefined && (
                    <span className="rounded-lg border border-kb-gold/40 bg-kb-gold/10 px-2.5 py-1 text-kb-gold">
                      RRR {Number(currentMatch.requiredRunRate).toFixed(2)}
                    </span>
                  )}
                {currentMatch.target !== null && currentMatch.target !== undefined && (
                  <span className="rounded-lg border border-kb-primary/35 bg-kb-primary/10 px-2.5 py-1 text-kb-primary">
                    Target {currentMatch.target}
                  </span>
                )}
              </div>
            </div>
          </Card>

          <AskMatchPanel
            matchId={currentMatch.slug}
            matchTitle={`${currentMatch.home} vs ${currentMatch.away}`}
          />
        </>
      )}
    </div>
  );
}

export default AskMatchPage;
