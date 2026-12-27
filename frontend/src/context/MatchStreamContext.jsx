import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { checkHealth, fetchLiveCricketMatches } from '../services/api';
import { useToast } from './ToastContext';

const MatchStreamContext = createContext(null);
const SEQ_KEY = 'kb_real_live_seq';

const readStoredSeq = () => {
  try {
    const raw = sessionStorage.getItem(SEQ_KEY);
    const parsed = Number.parseInt(raw || '0', 10);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  } catch (_err) {
    return 0;
  }
};

const writeStoredSeq = (seq) => {
  try {
    sessionStorage.setItem(SEQ_KEY, String(seq));
  } catch (_err) {
    // Ignore storage issues
  }
};

export const buildWsUrl = (channel, since = 0) => {
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) {
    const base = configured.replace(/\/$/, '');
    return `${base}?channel=${encodeURIComponent(channel)}&since=${since}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?channel=${encodeURIComponent(channel)}&since=${since}`;
};

export function MatchStreamProvider({ children }) {
  const { pushToast } = useToast();
  const pushToastRef = useRef(pushToast);
  pushToastRef.current = pushToast;

  const [matches, setMatches] = useState([]);
  const [selectedSlug, setSelectedSlug] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [healthStatus, setHealthStatus] = useState('loading');
  const [wsStatus, setWsStatus] = useState('connecting');
  const [lastSeq, setLastSeq] = useState(0);
  const [lastEvent, setLastEvent] = useState(null);
  const [lastChatMessage, setLastChatMessage] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(null);
  const [attribution, setAttribution] = useState('Powered by SportScore');
  const [attributionUrl, setAttributionUrl] = useState('https://sportscore.com');
  const [pollIntervalSeconds, setPollIntervalSeconds] = useState(60);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const lastSeqRef = useRef(0);

  const applyLivePayload = useCallback((payload) => {
    if (!payload || !Array.isArray(payload.matches)) return;
    // Strictly live matches only (defense in depth on client too)
    const onlyLive = payload.matches.filter(
      (m) =>
        m &&
        (m.isLive === true ||
          ['live', 'inprogress', 'in_progress'].includes(
            String(m.status || '').toLowerCase()
          ))
    );

    setMatches(onlyLive);
    setSelectedSlug((prev) => {
      if (prev && onlyLive.some((m) => m.slug === prev)) return prev;
      return onlyLive[0]?.slug || '';
    });
    setFetchedAt(payload.fetchedAt || new Date().toISOString());
    setAttribution(payload.attribution || 'Powered by SportScore');
    setAttributionUrl(payload.attributionUrl || 'https://sportscore.com');
    if (payload.pollIntervalSeconds) {
      setPollIntervalSeconds(payload.pollIntervalSeconds);
    }
    setWarning(payload.warning || '');
    setError('');
    setLoading(false);

    if (typeof payload.seq === 'number' && payload.seq > lastSeqRef.current) {
      lastSeqRef.current = payload.seq;
      setLastSeq(payload.seq);
      writeStoredSeq(payload.seq);
    }
  }, []);

  const refreshMetadata = useCallback(
    async ({ manual = false } = {}) => {
      if (manual) setRefreshing(true);
      try {
        const [healthRes, liveRes] = await Promise.allSettled([
          checkHealth(),
          fetchLiveCricketMatches(),
        ]);

        if (healthRes.status === 'fulfilled' && healthRes.value?.status === 'ok') {
          setHealthStatus('online');
        } else {
          setHealthStatus('offline');
        }

        if (liveRes.status === 'fulfilled') {
          applyLivePayload(liveRes.value);
        } else {
          const err = liveRes.reason;
          setError(
            err?.code === 'SPORTSCORE_NOT_CONFIGURED'
              ? err.message
              : 'Live cricket data temporarily unavailable.'
          );
          setMatches([]);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [applyLivePayload]
  );

  useEffect(() => {
    refreshMetadata({ manual: false });
  }, [refreshMetadata]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      refreshMetadata({ manual: false });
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
  }, [refreshMetadata]);

  // Persistent WebSocket connection on channel=live (periodic verified updates, zero fake balls)
  useEffect(() => {
    let cancelled = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    const stored = readStoredSeq();
    lastSeqRef.current = stored;
    setLastSeq(stored);

    const connect = () => {
      if (cancelled) return;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');

      socket = new WebSocket(buildWsUrl('live', lastSeqRef.current));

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

        if (msg.type === 'live_matches_updated') {
          if (typeof msg.seq === 'number' && msg.seq <= lastSeqRef.current) {
            return; // Deduplicate
          }
          applyLivePayload(msg);
          return;
        }

        if (msg.type === 'replay_complete') {
          setWsStatus('live');
          if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
            lastSeqRef.current = msg.lastSeq;
            setLastSeq(msg.lastSeq);
            writeStoredSeq(msg.lastSeq);
          }
          return;
        }

        if (msg.type === 'chat_message' && msg.message) {
          setLastChatMessage(msg.message);
          return;
        }

        if (
          msg.type === 'prediction_participation_updated' ||
          msg.type === 'prediction_locked' ||
          msg.type === 'prediction_settled' ||
          msg.type === 'leaderboard_updated'
        ) {
          setLastEvent({ ...msg, receivedAt: Date.now() });
          if (msg.type === 'prediction_settled') {
            pushToastRef.current({
              tone: 'success',
              title: 'Prediction Settled',
              message: `Verified result: ${msg.winningOption} (${msg.verifiedValue}). Points & leaderboard updated!`,
            });
          }
          return;
        }

        if (msg.type === 'provider_error') {
          setWarning(msg.message || 'Live cricket data temporarily unavailable.');
        }
      };

      socket.onerror = () => {
        // Reconnect handled by onclose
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
  }, [applyLivePayload]);

  const match = useMemo(
    () => matches.find((m) => m.slug === selectedSlug) || matches[0] || null,
    [matches, selectedSlug]
  );

  const value = useMemo(
    () => ({
      matches,
      match,
      selectedSlug: match?.slug || '',
      setSelectedSlug,
      loading,
      refreshing,
      error,
      warning,
      healthStatus,
      wsStatus,
      lastSeq,
      lastEvent,
      lastChatMessage,
      fetchedAt,
      attribution,
      attributionUrl,
      pollIntervalSeconds,
      isOnline,
      refreshMetadata,
    }),
    [
      matches,
      match,
      loading,
      refreshing,
      error,
      warning,
      healthStatus,
      wsStatus,
      lastSeq,
      lastEvent,
      lastChatMessage,
      fetchedAt,
      attribution,
      attributionUrl,
      pollIntervalSeconds,
      isOnline,
      refreshMetadata,
    ]
  );

  return (
    <MatchStreamContext.Provider value={value}>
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
