import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { checkHealth, fetchMatches, fetchMatchBallsSince } from '../services/api';
import { useToast } from './ToastContext';
import { loadOfflineSnapshot, saveOfflineSnapshot } from '../utils/offlineCache';
import { notifyWicketFall } from '../utils/wicketNotifications';

const MatchStreamContext = createContext(null);

const seqStorageKey = (matchId) => `kb_last_seq_${matchId}`;

const readStoredSeq = (matchId) => {
  try {
    const raw = sessionStorage.getItem(seqStorageKey(matchId));
    const parsed = Number.parseInt(raw || '0', 10);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  } catch (_err) {
    return 0;
  }
};

const writeStoredSeq = (matchId, seq) => {
  try {
    sessionStorage.setItem(seqStorageKey(matchId), String(seq));
  } catch (_err) {
    // Ignore storage quota errors
  }
};

const buildWsUrl = (matchId, since) => {
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) {
    const base = configured.replace(/\/$/, '');
    return `${base}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
};

export function MatchStreamProvider({ children }) {
  const { pushToast } = useToast();

  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [matches, setMatches] = useState([]);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [healthStatus, setHealthStatus] = useState('loading');

  const [wsStatus, setWsStatus] = useState('idle'); // idle | connecting | replaying | live | reconnecting
  const [lastSeq, setLastSeq] = useState(0);
  const [wsError, setWsError] = useState('');
  const [lastEvent, setLastEvent] = useState(null);
  const [lastChatMessage, setLastChatMessage] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [usingCachedData, setUsingCachedData] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const lastSeqRef = useRef(0);
  const hydratedRef = useRef(false);
  const pushToastRef = useRef(pushToast);
  pushToastRef.current = pushToast;

  // Listen to browser online/offline transitions
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setUsingCachedData(false);
    };
    const onOffline = () => {
      setIsOnline(false);
      setWsStatus('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshMetadata = useCallback(async () => {
    try {
      const [healthRes, matchesRes] = await Promise.all([
        checkHealth(),
        fetchMatches(),
      ]);

      setHealthStatus(healthRes?.status === 'ok' ? 'online' : 'offline');

      const list = Array.isArray(matchesRes?.matches) ? matchesRes.matches : [];
      setMatches(list);

      const selected =
        list.find((m) => m.matchId === activeMatchId) || list[0] || null;

      setMatch(selected);
      if (selected && selected.matchId !== activeMatchId) {
        setActiveMatchId(selected.matchId);
      }
      setUsingCachedData(false);
      setLastSyncedAt(new Date().toISOString());
      setError('');
    } catch (err) {
      setHealthStatus('offline');
      // Offline scorecard fallback: load last cached match snapshot if available
      const cached = loadOfflineSnapshot(activeMatchId);
      if (cached && cached.match) {
        setMatch(cached.match);
        setBalls(cached.balls || []);
        setLastSyncedAt(cached.savedAt || null);
        setUsingCachedData(true);
        setError('');
      } else {
        setError(err.message || 'Unable to reach the backend API.');
      }
    } finally {
      setLoading(false);
    }
  }, [activeMatchId]);

  useEffect(() => {
    refreshMetadata();
  }, [refreshMetadata]);

  // Persist latest live match snapshot for offline scorecard support (B3)
  useEffect(() => {
    if (!match?.matchId || usingCachedData) return;
    saveOfflineSnapshot(match.matchId, { match, balls, lastSeq });
    setLastSyncedAt(new Date().toISOString());
  }, [match, balls, lastSeq, usingCachedData]);

  // Load initial historical balls once when active match is ready so UI shows
  // full history immediately even after a page reload preserving lastSeq.
  useEffect(() => {
    if (!match?.matchId || hydratedRef.current) return;
    hydratedRef.current = true;
    fetchMatchBallsSince(match.matchId, 0)
      .then((res) => {
        if (Array.isArray(res?.balls) && res.balls.length > 0) {
          setBalls((prev) => {
            const seen = new Set(prev.map((b) => b.seq));
            const merged = [...prev];
            for (const b of res.balls) {
              if (!seen.has(b.seq)) {
                merged.push(b);
                seen.add(b.seq);
              }
            }
            merged.sort((a, b) => a.seq - b.seq);
            return merged.slice(-200);
          });
        }
      })
      .catch(() => {
        // WS replay will still deliver missed balls
      });
  }, [match?.matchId]);

  // Single persistent native WebSocket connection shared across ALL pages
  useEffect(() => {
    if (!match?.matchId) return undefined;

    const matchId = match.matchId;
    let cancelled = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    // Preserve last received seq across page refreshes, clamping if DB was reset
    let initialSeq = readStoredSeq(matchId);
    if (typeof match.lastSeq === 'number' && initialSeq > match.lastSeq) {
      initialSeq = match.lastSeq;
      writeStoredSeq(matchId, initialSeq);
    }
    lastSeqRef.current = initialSeq;
    setLastSeq(initialSeq);

    const connect = () => {
      if (cancelled) return;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      setWsError('');

      const url = buildWsUrl(matchId, lastSeqRef.current);
      socket = new WebSocket(url);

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

        if (msg.type === 'ball' && msg.ball) {
          if (msg.seq > lastSeqRef.current) {
            lastSeqRef.current = msg.seq;
            setLastSeq(msg.seq);
            writeStoredSeq(matchId, msg.seq);

            const ball = msg.ball;
            setBalls((prev) => {
              if (prev.some((b) => b.seq === ball.seq)) return prev;
              const next = [...prev, ball];
              next.sort((a, b) => a.seq - b.seq);
              return next.slice(-200);
            });

            setMatch((prev) => {
              if (!prev || prev.matchId !== ball.matchId) return prev;
              const s = ball.scoreAfter;
              return {
                ...prev,
                innings: ball.innings,
                currentScore: s?.currentScore ?? prev.currentScore,
                wickets: s?.wickets ?? prev.wickets,
                legalBalls: s?.legalBalls ?? prev.legalBalls,
                overs: s?.overs ?? prev.overs,
                runRate: s?.runRate ?? prev.runRate,
                lastSeq: Math.max(prev.lastSeq || 0, ball.seq),
                striker: ball.batter || prev.striker,
                currentBowler: ball.bowler || prev.currentBowler,
              };
            });

            // Only announce live events (never spam replay bursts)
            if (!msg.replayed) {
              const scoreText = `${ball.scoreAfter?.currentScore ?? 0} for ${ball.scoreAfter?.wickets ?? 0}`;
              if (ball.wicket) {
                setLiveAnnouncement(`Wicket! ${ball.batter} dismissed (${ball.wicketType}). Score ${scoreText}.`);
                notifyWicketFall(ball); // Deduplicated browser push notification (B1)
                pushToastRef.current({
                  tone: 'wicket',
                  title: `WICKET · ${ball.oversDisplay}`,
                  message: `${ball.batter} out (${ball.wicketType}) off ${ball.bowler}. Score: ${ball.scoreAfter?.currentScore}/${ball.scoreAfter?.wickets}`,
                  durationMs: 6000,
                });
              } else {
                setLiveAnnouncement(
                  `Ball ${ball.oversDisplay}: ${ball.label}. Score ${scoreText}.`
                );
              }
            }
          }
          return;
        }

        if (msg.type === 'replay_complete') {
          setWsStatus('live');
          if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
            setLastSeq(msg.lastSeq);
            writeStoredSeq(matchId, msg.lastSeq);
          }
          return;
        }

        if (msg.type === 'commentary_updated' && typeof msg.seq === 'number') {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq
                ? {
                    ...b,
                    commentary: msg.commentary,
                    commentaryStatus: msg.commentaryStatus,
                  }
                : b
            )
          );
          setLastEvent(msg);
          return;
        }

        if (msg.type === 'chat_message' && msg.message) {
          setLastChatMessage(msg.message);
          return;
        }

        if (
          msg.type === 'prediction_locked' ||
          msg.type === 'prediction_settled' ||
          msg.type === 'leaderboard_updated' ||
          msg.type === 'summary_ready'
        ) {
          setLastEvent(msg);
          if (msg.type === 'prediction_settled') {
            pushToastRef.current({
              tone: 'success',
              title: `Over ${msg.over} Settled`,
              message: `Actual runs: ${msg.actualRuns} (${msg.actualBucket}). Leaderboard updated!`,
            });
          } else if (msg.type === 'summary_ready') {
            pushToastRef.current({
              tone: 'info',
              title: `Innings ${msg.innings} Summary Ready`,
              message: 'Three verified match highlights are now available.',
            });
          }
          return;
        }

        if (msg.type === 'error') {
          setWsError(msg.message || 'WebSocket error.');
        }
      };

      socket.onerror = () => {
        if (cancelled) return;
        setWsError('WebSocket connection interrupted.');
      };

      socket.onclose = () => {
        if (cancelled) return;
        attempt += 1;
        setWsStatus('reconnecting');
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
  }, [match?.matchId]);

  const value = useMemo(
    () => ({
      activeMatchId,
      setActiveMatchId,
      matches,
      match,
      balls,
      loading,
      error,
      healthStatus,
      wsStatus,
      lastSeq,
      wsError,
      lastEvent,
      lastChatMessage,
      isOnline,
      usingCachedData,
      lastSyncedAt,
      refreshMetadata,
    }),
    [
      activeMatchId,
      matches,
      match,
      balls,
      loading,
      error,
      healthStatus,
      wsStatus,
      lastSeq,
      wsError,
      lastEvent,
      lastChatMessage,
      isOnline,
      usingCachedData,
      lastSyncedAt,
      refreshMetadata,
    ]
  );

  return (
    <MatchStreamContext.Provider value={value}>
      {/* Screen-reader live region for score & wicket announcements */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>
      {children}
    </MatchStreamContext.Provider>
  );
}

export function useMatchStream() {
  const ctx = useContext(MatchStreamContext);
  if (!ctx) {
    throw new Error('useMatchStream must be used inside a MatchStreamProvider.');
  }
  return ctx;
}

export default MatchStreamContext;
