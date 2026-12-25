import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Card from './Card';
import Button from './Button';
import LoadingSpinner from './LoadingSpinner';
import EmptyState from './EmptyState';
import { useAuth } from '../context/AuthContext';
import { fetchChatMessages, sendChatMessage } from '../services/api';

const MAX_CHAT_LENGTH = 300;

export function ChatPanel({ matchId = 'demo', lastChatMessage = null }) {
  const { isAuthenticated, user } = useAuth();
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState(null); // { kind: 'moderation' | 'ratelimit' | 'error', message }
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const listEndRef = useRef(null);

  const appendUniqueMessages = useCallback((incoming, prepend = false) => {
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => m?.id && !seen.has(m.id));
      if (fresh.length === 0) return prev;
      return prepend ? [...fresh, ...prev] : [...prev, ...fresh];
    });
  }, []);

  const loadInitial = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    try {
      const data = await fetchChatMessages(matchId, { limit: 20 });
      setMessages(data.messages || []);
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor || null);
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner({
        kind: 'error',
        message: err.message || 'Unable to load match chat.',
      });
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Real-time append from native WebSocket chat_message event
  useEffect(() => {
    if (!lastChatMessage || lastChatMessage.matchId !== matchId) return;
    appendUniqueMessages([lastChatMessage], false);
  }, [lastChatMessage, matchId, appendUniqueMessages]);

  // Countdown timer for rate-limit feedback
  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const handleLoadOlder = async () => {
    if (!nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await fetchChatMessages(matchId, {
        limit: 20,
        before: nextCursor,
      });
      appendUniqueMessages(data.messages || [], true);
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor || null);
    } catch (err) {
      setErrorBanner({
        kind: 'error',
        message: err.message || 'Could not load older messages.',
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setErrorBanner({ kind: 'error', message: 'Please enter a message before sending.' });
      return;
    }
    if (trimmed.length > MAX_CHAT_LENGTH) {
      setErrorBanner({
        kind: 'error',
        message: `Message must not exceed ${MAX_CHAT_LENGTH} characters.`,
      });
      return;
    }

    setSending(true);
    setErrorBanner(null);
    try {
      const data = await sendChatMessage(matchId, trimmed);
      if (data?.message) {
        appendUniqueMessages([data.message], false);
        setText('');
        listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch (err) {
      if (err.status === 429) {
        const retrySec = err.details?.[0]?.retryAfterSeconds || 10;
        setCooldownSeconds(retrySec);
        setErrorBanner({
          kind: 'ratelimit',
          message: err.message || `Slow down — retry in ${retrySec}s.`,
        });
      } else if (err.status === 422) {
        setErrorBanner({
          kind: 'moderation',
          message: err.message || 'Message blocked by AI safety moderation.',
        });
      } else if (err.status === 503) {
        setErrorBanner({
          kind: 'moderation',
          message:
            err.message ||
            'AI moderation is temporarily unavailable. Your message was not posted.',
        });
      } else {
        setErrorBanner({
          kind: 'error',
          message: err.message || 'Unable to send message.',
        });
      }
    } finally {
      setSending(false);
    }
  };

  const bannerStyles = {
    ratelimit: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
    moderation: 'border-red-500/40 bg-red-500/10 text-red-200',
    error: 'border-red-500/30 bg-red-500/10 text-red-300',
  };

  return (
    <section aria-labelledby="chat-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="chat-heading" className="text-xl font-semibold text-kb-text">
            Live Fan Chat
          </h2>
          <p className="text-xs text-kb-secondary">
            AI-moderated match chat · Max 5 messages per 10 seconds
          </p>
        </div>
        <span className="font-mono text-xs text-kb-secondary">
          match: {matchId}
        </span>
      </div>

      <Card className="p-0 overflow-hidden flex flex-col">
        {/* Message List */}
        <div className="h-80 overflow-y-auto p-4 space-y-3 bg-kb-bg/40">
          {hasMore && (
            <div className="flex justify-center pb-2">
              <Button
                variant="secondary"
                onClick={handleLoadOlder}
                disabled={loadingOlder}
                className="px-3 py-1 text-xs"
              >
                {loadingOlder ? 'Loading...' : 'Load older messages'}
              </Button>
            </div>
          )}

          {loading ? (
            <div className="flex h-full items-center justify-center">
              <LoadingSpinner label="Loading fan chat..." />
            </div>
          ) : messages.length === 0 ? (
            <EmptyState
              title="No messages yet"
              description="Be the first fan to react to the live action!"
            />
          ) : (
            messages.map((msg) => {
              const isMine = user?.id && msg.userId === user.id;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm border ${
                      isMine
                        ? 'bg-kb-primary/20 border-kb-primary/40 text-kb-text'
                        : 'bg-kb-card border-kb-border text-kb-text'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px] text-kb-secondary mb-1">
                      <span className={`font-semibold ${isMine ? 'text-kb-accent' : 'text-kb-text'}`}>
                        {isMine ? 'You' : msg.username}
                      </span>
                      <time dateTime={msg.createdAt}>
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                    <p className="break-words leading-relaxed">{msg.text}</p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Feedback Banner */}
        {errorBanner && (
          <div
            role="alert"
            className={`mx-4 mt-3 rounded-lg border px-3 py-2 text-xs ${bannerStyles[errorBanner.kind] || bannerStyles.error}`}
          >
            <strong className="uppercase tracking-wider mr-2">
              {errorBanner.kind === 'ratelimit'
                ? `Rate Limit${cooldownSeconds > 0 ? ` (${cooldownSeconds}s)` : ''}:`
                : errorBanner.kind === 'moderation'
                  ? 'Moderation:'
                  : 'Error:'}
            </strong>
            {errorBanner.message}
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-kb-border p-4 bg-kb-card">
          {!isAuthenticated ? (
            <p className="text-sm text-kb-secondary text-center">
              <Link to="/login" className="font-medium text-kb-accent hover:underline">
                Sign in
              </Link>{' '}
              as a fan to join the live chat.
            </p>
          ) : user?.role !== 'fan' ? (
            <p className="text-sm text-amber-300 text-center">
              Only fan accounts can post in live fan chat.
            </p>
          ) : (
            <form onSubmit={handleSend} className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (errorBanner) setErrorBanner(null);
                  }}
                  maxLength={MAX_CHAT_LENGTH}
                  placeholder="Share your reaction... (e.g. Great six!)"
                  aria-label="Chat message"
                  disabled={sending}
                  className="flex-1 rounded-lg border border-kb-border bg-kb-bg px-3.5 py-2 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-accent focus:outline-none"
                />
                <Button
                  type="submit"
                  disabled={sending || cooldownSeconds > 0 || !text.trim()}
                >
                  {sending
                    ? 'Checking...'
                    : cooldownSeconds > 0
                      ? `Wait ${cooldownSeconds}s`
                      : 'Send'}
                </Button>
              </div>
              <div className="flex justify-between text-[11px] text-kb-secondary">
                <span>Messages are checked by Gemini moderation before broadcast.</span>
                <span className="tabular-nums">
                  {text.length}/{MAX_CHAT_LENGTH}
                </span>
              </div>
            </form>
          )}
        </div>
      </Card>
    </section>
  );
}

export default ChatPanel;
