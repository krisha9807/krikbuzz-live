import { useEffect, useRef, useState } from 'react';

const buildWsUrl = (matchId, since) => {
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) {
    const base = configured.replace(/\/$/, '');
    return `${base}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
};

/**
 * Native WebSocket hook connecting to /ws?matchId=<id>&since=<lastSeq>.
 * Uses exponential backoff reconnects and strict seq deduplication — zero polling.
 */
export function useMatchWebSocket(matchId, onBall, onEvent) {
  const [status, setStatus] = useState('idle'); // idle | connecting | replaying | live | reconnecting
  const [lastSeq, setLastSeq] = useState(0);
  const [wsError, setWsError] = useState(null);

  const lastSeqRef = useRef(0);
  const onBallRef = useRef(onBall);
  const onEventRef = useRef(onEvent);
  onBallRef.current = onBall;
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!matchId) return undefined;

    let cancelled = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    lastSeqRef.current = 0;
    setLastSeq(0);

    const connect = () => {
      if (cancelled) return;
      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      setWsError(null);

      const url = buildWsUrl(matchId, lastSeqRef.current);
      socket = new WebSocket(url);

      socket.onopen = () => {
        if (cancelled) return;
        attempt = 0;
        setStatus('replaying');
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ball' && msg.ball) {
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
              setLastSeq(msg.seq);
              if (onBallRef.current) {
                onBallRef.current(msg.ball, msg);
              }
            }
            return;
          }
          if (msg.type === 'replay_complete') {
            setStatus('live');
            if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
              lastSeqRef.current = msg.lastSeq;
              setLastSeq(msg.lastSeq);
            }
            return;
          }
          if (
            msg.type === 'prediction_locked' ||
            msg.type === 'prediction_settled' ||
            msg.type === 'leaderboard_updated' ||
            msg.type === 'chat_message' ||
            msg.type === 'commentary_updated'
          ) {
            if (onEventRef.current) {
              onEventRef.current(msg);
            }
            return;
          }
          if (msg.type === 'error') {
            setWsError(msg.message || 'WebSocket error.');
          }
        } catch (_err) {
          // Ignore malformed server frame defensively
        }
      };

      socket.onerror = () => {
        if (cancelled) return;
        setWsError('WebSocket connection interrupted.');
      };

      socket.onclose = () => {
        if (cancelled) return;
        attempt += 1;
        setStatus('reconnecting');
        const delayMs = Math.min(10000, 500 * 2 ** Math.min(attempt, 5)) + Math.floor(Math.random() * 250);
        reconnectTimer = setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) {
        socket.close();
      }
    };
  }, [matchId]);

  return { status, lastSeq, wsError };
}

export default useMatchWebSocket;
