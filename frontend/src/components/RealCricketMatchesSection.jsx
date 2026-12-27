import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  ExternalLink,
  Globe,
  RefreshCw,
} from 'lucide-react';
import Card from './Card';
import Button from './Button';
import StatusBadge from './StatusBadge';
import ErrorState from './ErrorState';
import EmptyState from './EmptyState';
import { CardListSkeleton } from './Skeleton';
import { fetchRealCricketMatches } from '../services/api';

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
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-kb-border bg-kb-surface text-[11px] font-bold text-kb-text"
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

const formatInningsMeta = (innings = []) => {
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

const getStatusBadgeProps = (status, statusText) => {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'live' || normalized === 'inprogress' || normalized === 'in_progress') {
    return { status: 'live', label: statusText || 'LIVE' };
  }
  if (normalized === 'finished' || normalized === 'ended' || normalized === 'completed') {
    return { status: 'planned', label: statusText || 'FINISHED' };
  }
  if (normalized === 'notstarted' || normalized === 'upcoming' || normalized === 'scheduled') {
    return { status: 'gold', label: statusText || 'UPCOMING' };
  }
  return { status: 'planned', label: statusText || status?.toUpperCase() || 'STATUS' };
};

const formatLocalTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export function RealCricketMatchesSection() {
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [date, setDate] = useState(today);
  const [tab, setTab] = useState('live'); // 'live' | 'fixtures' | 'all'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadMatches = useCallback(async (selectedDate, manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await fetchRealCricketMatches({ date: selectedDate });
      setData(result);
      setError('');
      // Default gracefully to fixtures if there are no live matches
      if (
        !manual &&
        Array.isArray(result?.live) &&
        result.live.length === 0 &&
        Array.isArray(result?.fixtures) &&
        result.fixtures.length > 0
      ) {
        setTab('fixtures');
      }
    } catch (err) {
      setError(
        err.message ||
          'Unable to load real cricket matches from SportScore right now.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMatches(date, false);
  }, [date, loadMatches]);

  const liveList = data?.live || [];
  const fixturesList = data?.fixtures || [];
  const allList = data?.matches || [];

  const visibleMatches =
    tab === 'live' ? liveList : tab === 'fixtures' ? fixturesList : allList;

  const tabs = [
    { id: 'live', label: `Live (${liveList.length})` },
    { id: 'fixtures', label: `Fixtures & Results (${fixturesList.length})` },
    { id: 'all', label: `All (${allList.length})` },
  ];

  return (
    <section aria-labelledby="real-cricket-heading" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="real-cricket-heading"
              className="font-display text-xl font-bold text-kb-text flex items-center gap-2"
            >
              <Globe className="h-5 w-5 text-kb-primary" aria-hidden="true" />
              Real Cricket Scores
            </h2>
            <a
              href={data?.attributionUrl || 'https://sportscore.com'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-kb-border bg-kb-surface px-2.5 py-0.5 text-[11px] font-medium text-kb-secondary hover:text-kb-primary hover:border-kb-primary/40 transition-colors"
            >
              Powered by SportScore
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <p className="mt-1 text-xs text-kb-secondary">
            Live international &amp; domestic matches cached server-side for 60 seconds.
            {data?.fetchedAt && (
              <span className="ml-1.5 font-mono text-[11px] opacity-80">
                Updated {new Date(data.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {data.cached ? ' (cached)' : ''}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-kb-border bg-kb-card px-2.5 py-1.5 text-xs text-kb-secondary">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">Fixtures date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                if (e.target.value) setDate(e.target.value);
              }}
              className="bg-transparent text-xs text-kb-text focus:outline-none"
            />
          </label>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => loadMatches(date, true)}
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Real cricket match filters">
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'border-kb-primary/45 bg-kb-primary/15 text-kb-primary'
                  : 'border-kb-border bg-kb-card text-kb-secondary hover:text-kb-text hover:border-kb-border-hover'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Stale / Partial Warning */}
      {data?.warning && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-kb-gold/40 bg-kb-gold/10 px-4 py-2.5 text-xs text-kb-gold"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{data.warning}</span>
        </div>
      )}

      {loading && <CardListSkeleton count={4} />}

      {/* Inline Refresh / Date-Change Error */}
      {!loading && error && data && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-kb-danger/40 bg-kb-danger/10 px-4 py-2.5 text-xs text-kb-danger"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <Button variant="secondary" size="sm" onClick={() => loadMatches(date, true)}>
            Retry
          </Button>
        </div>
      )}

      {!loading && error && !data && (
        <ErrorState
          title="SportScore matches unavailable"
          message={error}
          onRetry={() => loadMatches(date, false)}
        />
      )}

      {!loading && !error && visibleMatches.length === 0 && (
        <EmptyState
          icon={Globe}
          title={tab === 'live' ? 'No live matches right now' : 'No fixtures found for this date'}
          description="Try switching tabs or picking another date. The simulated demo match centre above continues running live."
        />
      )}

      {!loading && visibleMatches.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleMatches.slice(0, 12).map((match, idx) => {
            const badge = getStatusBadgeProps(match.status, match.statusText);
            const homeMeta = formatInningsMeta(match.homeInnings);
            const awayMeta = formatInningsMeta(match.awayInnings);
            const cardKey =
              match.slug || `${match.home}-${match.away}-${match.time || idx}`;

            const content = (
              <Card
                hover={Boolean(match.slug)}
                className="h-full p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-kb-secondary">
                        {match.competition || 'Cricket Match'}
                        {match.country ? ` · ${match.country}` : ''}
                      </p>
                      {match.time && (
                        <p className="mt-0.5 text-[11px] text-kb-secondary/80 tabular-nums">
                          {formatLocalTime(match.time)}
                        </p>
                      )}
                    </div>
                    <StatusBadge status={badge.status} label={badge.label} />
                  </div>

                  {/* Teams & Scores */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo src={match.homeLogo} name={match.home} />
                        <span
                          className={`truncate text-sm font-semibold ${
                            match.winner === 'home' ? 'text-kb-primary' : 'text-kb-text'
                          }`}
                        >
                          {match.home}
                        </span>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-display text-sm font-extrabold text-kb-text">
                          {match.homeScore || '—'}
                        </p>
                        {homeMeta && homeMeta !== match.homeScore && (
                          <p className="text-[11px] text-kb-secondary">{homeMeta}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <TeamLogo src={match.awayLogo} name={match.away} />
                        <span
                          className={`truncate text-sm font-semibold ${
                            match.winner === 'away' ? 'text-kb-primary' : 'text-kb-text'
                          }`}
                        >
                          {match.away}
                        </span>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <p className="font-display text-sm font-extrabold text-kb-text">
                          {match.awayScore || '—'}
                        </p>
                        {awayMeta && awayMeta !== match.awayScore && (
                          <p className="text-[11px] text-kb-secondary">{awayMeta}</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Result / Footer */}
                <div className="flex items-center justify-between gap-2 border-t border-kb-border/60 pt-3">
                  <p className="truncate text-xs text-kb-secondary">
                    {match.resultText ||
                      match.statusText ||
                      (match.status === 'live' ? 'Match in progress' : 'View match details')}
                  </p>
                  {match.slug && (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-kb-primary">
                      Details
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </Card>
            );

            return match.slug ? (
              <Link
                key={cardKey}
                to={`/cricket/${encodeURIComponent(match.slug)}`}
                className="block focus-visible:rounded-2xl"
              >
                {content}
              </Link>
            ) : (
              <div key={cardKey}>{content}</div>
            );
          })}
        </div>
      )}

      {!loading && visibleMatches.length > 12 && (
        <p className="text-center text-xs text-kb-secondary">
          Showing 12 of {visibleMatches.length} matches from SportScore.
        </p>
      )}
    </section>
  );
}

export default RealCricketMatchesSection;

