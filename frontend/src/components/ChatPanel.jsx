import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ChevronUp,
  Clock,
  Loader2,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import Card from './Card';
import Button from './Button';
import LoadingSpinner from './LoadingSpinner';
import EmptyState from './EmptyState';
import { UserAvatar } from './BroadcastUI';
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
      if (err.status === 429 && err.code === 'MODERATION_RATE_LIMITED') {
        setErrorBanner({
          kind: 'moderation',
          message:
            err.message ||
            'Chat moderation is briefly rate-limited. Please wait a moment and try again.',
        });
      } else if (err.status === 429) {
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

  const bannerConfig = {
    ratelimit: {
      style: 'border-kb-gold/40 bg-kb-gold/10 text-kb-gold',
      icon: Clock,
      label: `Rate Limit${cooldownSeconds > 0 ? ` (${cooldownSeconds}s)` : ''}`,
    },
    moderation: {
      style: 'border-kb-danger/45 bg-kb-danger/10 text-red-200',
      icon: ShieldAlert,
      label: 'Moderation',
    },
    error: {
      style: 'border-kb-danger/35 bg-kb-danger/10 text-red-200',
      icon: AlertCircle,
      label: 'Error',
    },
  };

  return (
    <section aria-labelledby="chat-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="chat-heading"
            className="font-display text-lg font-bold text-kb-text flex items-center gap-2"
          >
            <MessageSquare className="h-5 w-5 text-kb-primary" aria-hidden="true" />
            Match Room
          </h2>
          <p className="mt-0.5 text-xs text-kb-secondary flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-kb-primary shrink-0" aria-hidden="true" />
            Gemini-moderated chat · Max 5 messages per 10 seconds
          </p>
        </div>
        <span className="rounded-full border border-kb-border bg-kb-surface px-2.5 py-0.5 font-mono text-[11px] text-kb-secondary">
          room: {matchId}
        </span>
      </div>

      <Card className="p-0 overflow-hidden flex flex-col">
        {/* Room Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-kb-border bg-kb-surface/50">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-kb-primary animate-pulse-dot" aria-hidden="true" />
            <span className="text-xs font-semibold text-kb-text">Live Supporters Feed</span>
          </div>
          <span className="text-[11px] text-kb-secondary tabular-nums">
            {messages.length} loaded
          </span>
        </div>

        {/* Message List */}
        <div className="h-[26rem] overflow-y-auto px-4 py-4 space-y-3.5 bg-kb-bg/55">
          {hasMore && (
            <div className="flex justify-center pb-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleLoadOlder}
                disabled={loadingOlder}
              >
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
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
              icon={MessageSquare}
              title="No messages yet"
              description="Be the first fan to react to the live action!"
            />
          ) : (
            messages.map((msg) => {
              const isMine = user?.id && msg.userId === user.id;
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2.5 animate-fade-up ${
                    isMine ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <UserAvatar
                    name={isMine ? user?.name || 'You' : msg.username}
                    size="sm"
                    accent={isMine}
                  />
                  <div
                    className={`max-w-[82%] sm:max-w-[72%] space-y-1 flex flex-col ${
                      isMine ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div className="flex items-center gap-2 px-1 text-[11px] text-kb-secondary">
                      <span className={`font-semibold ${isMine ? 'text-kb-primary' : 'text-kb-text'}`}>
                        {isMine ? 'You' : msg.username}
                      </span>
                      <time dateTime={msg.createdAt} className="tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                    <div
                      className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words border ${
                        isMine
                          ? 'rounded-br-sm bg-kb-primary/15 border-kb-primary/35 text-kb-text'
                          : 'rounded-bl-sm bg-kb-surface border-kb-border text-kb-text'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Feedback Banner */}
        {errorBanner && (() => {
          const cfg = bannerConfig[errorBanner.kind] || bannerConfig.error;
          const Icon = cfg.icon;
          return (
            <div
              role="alert"
              className={`mx-4 mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${cfg.style}`}
            >
              <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-snug">
                <strong className="uppercase tracking-wider mr-1.5">{cfg.label}:</strong>
                {errorBanner.message}
              </p>
            </div>
          );
        })()}

        {/* Composer */}
        <div className="border-t border-kb-border p-4 bg-kb-card">
          {!isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-kb-border bg-kb-surface/50 px-4 py-3">
              <p className="text-sm text-kb-secondary">
                Sign in as a fan to share live reactions with other supporters.
              </p>
              <Link to="/login">
                <Button size="sm">Sign In to Chat</Button>
              </Link>
            </div>
          ) : user?.role !== 'fan' ? (
            <p className="text-sm text-kb-gold text-center py-1">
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
                  placeholder="Share your reaction... (e.g. What a cover drive!)"
                  aria-label="Chat message"
                  disabled={sending}
                  className="flex-1 min-w-0 rounded-xl border border-kb-border bg-kb-bg px-4 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-primary focus:outline-none focus:ring-1 focus:ring-kb-primary/40"
                />
                <Button
                  type="submit"
                  disabled={sending || cooldownSeconds > 0 || !text.trim()}
                  className="shrink-0"
                >
                  {sending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span className="hidden sm:inline">Checking...</span>
                    </>
                  ) : cooldownSeconds > 0 ? (
                    <>
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      <span>{cooldownSeconds}s</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Send</span>
                    </>
                  )}
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-kb-secondary">
                <span>Checked by Gemini moderation before broadcast.</span>
                <span
                  className={`tabular-nums ${
                    text.length > MAX_CHAT_LENGTH - 30 ? 'text-kb-gold font-semibold' : ''
                  }`}
                >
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
