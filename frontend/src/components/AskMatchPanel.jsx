import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Database,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import Card from './Card';
import Button from './Button';
import { UserAvatar } from './BroadcastUI';
import { useAuth } from '../context/AuthContext';
import { askTheMatch } from '../services/api';
import { useVoiceInput } from '../hooks/useVoiceInput';

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is batting currently?',
  'Who is the current bowler?',
  'How many wickets have fallen?',
  'What is the current run rate?',
  'Who is the top scorer?',
  'How many runs are required to win?',
  'What happened in the previous over?',
  'Show the batting performance.',
  'Explain the current match situation.',
  'Who has the best bowling figures?',
];

export function AskMatchPanel({ matchId, matchTitle = '' }) {
  const { user } = useAuth();
  const [question, setQuestion] = useState('');
  // Per-match conversation isolation — switching matches never mixes contexts!
  const [conversations, setConversations] = useState({});
  const [loading, setLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const endRef = useRef(null);

  const messages = matchId ? conversations[matchId] || [] : [];

  const {
    isSupported: voiceSupported,
    ttsSupported,
    listening,
    speaking,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useVoiceInput({
    onTranscript: (transcript) => {
      setQuestion(transcript);
    },
  });

  useEffect(() => {
    stopSpeaking();
    setSpeakingId(null);
    setQuestion('');
  }, [matchId, stopSpeaking]);

  useEffect(() => {
    if (!speaking) setSpeakingId(null);
  }, [speaking]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, loading]);

  const appendMessage = (targetMatchId, msg) => {
    setConversations((prev) => ({
      ...prev,
      [targetMatchId]: [...(prev[targetMatchId] || []), msg],
    }));
  };

  const clearCurrentConversation = () => {
    stopSpeaking();
    if (!matchId) return;
    setConversations((prev) => ({ ...prev, [matchId]: [] }));
  };

  const submitQuestion = async (rawQuestion) => {
    const trimmed = rawQuestion.trim();
    if (!matchId || trimmed.length < 3 || loading) return;

    const targetMatchId = matchId;
    appendMessage(targetMatchId, {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    });
    setQuestion('');
    setLoading(true);

    try {
      const data = await askTheMatch(targetMatchId, trimmed);
      const answeredMatchLabel =
        data?.match?.home && data?.match?.away
          ? `${data.match.home} vs ${data.match.away}`
          : matchTitle;
      const endedNotice =
        data?.match && data.match.isLive === false
          ? ` (Note: ${data.match.statusText || data.match.status || 'Match ended'})`
          : '';

      appendMessage(targetMatchId, {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: `${data?.answer || 'Sorry, this information is currently unavailable from the cricket data provider.'}${endedNotice}`,
        matchLabel: answeredMatchLabel,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      appendMessage(targetMatchId, {
        id: `e_${Date.now()}`,
        role: 'error',
        text:
          err.message ||
          'AI service is temporarily unavailable. Please try again shortly.',
        timestamp: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitQuestion(question);
  };

  const handleSpeakToggle = (msg) => {
    if (speaking && speakingId === msg.id) {
      stopSpeaking();
      setSpeakingId(null);
    } else {
      setSpeakingId(msg.id);
      speak(msg.text);
    }
  };

  return (
    <section aria-labelledby="ask-match-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="ask-match-heading"
            className="font-display text-lg font-bold text-kb-text flex items-center gap-2"
          >
            <Sparkles className="h-5 w-5 text-kb-primary" aria-hidden="true" />
            Discussing: <span className="text-[#10D6A0]">{matchTitle || matchId}</span>
          </h2>
          <p className="mt-0.5 text-xs text-kb-secondary flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-kb-primary shrink-0" aria-hidden="true" />
            Answers grounded strictly in verified SportScore live data for this match only.
          </p>
        </div>
        {messages.length > 0 && (
          <Button variant="ghost" size="sm" onClick={clearCurrentConversation}>
            Clear Chat
          </Button>
        )}
      </div>

      <Card className="p-0 overflow-hidden flex flex-col">
        {/* Conversation Area */}
        <div className="min-h-[22rem] max-h-[30rem] overflow-y-auto p-4 sm:p-5 space-y-4 bg-kb-bg/55">
          {messages.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-kb-primary/35 bg-kb-primary/12 text-kb-primary">
                <Bot className="h-7 w-7" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <h3 className="font-display text-base font-bold text-kb-text">
                  Ask anything about {matchTitle || 'this live match'}
                </h3>
                <p className="text-xs text-kb-secondary leading-relaxed">
                  Every stat is validated against the selected match&apos;s verified SportScore data — Gemini never invents numbers or mixes matches.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-2xl pt-1">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => submitQuestion(q)}
                    className="rounded-full border border-kb-border bg-kb-card px-3.5 py-1.5 text-xs font-medium text-kb-secondary hover:border-kb-primary/60 hover:text-kb-primary hover:bg-kb-primary/8 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div
                      key={msg.id}
                      className="flex items-end justify-end gap-2.5 animate-fade-up"
                    >
                      <div className="max-w-[82%] rounded-2xl rounded-br-sm border border-kb-primary/35 bg-kb-primary/15 px-4 py-2.5 text-sm text-kb-text leading-relaxed">
                        {msg.text}
                      </div>
                      <UserAvatar name={user?.name || 'You'} size="sm" accent />
                    </div>
                  );
                }

                if (msg.role === 'error') {
                  return (
                    <div
                      key={msg.id}
                      role="alert"
                      className="flex items-start gap-2.5 animate-fade-up"
                    >
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-kb-danger/40 bg-kb-danger/15 text-kb-danger">
                        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="max-w-[82%] rounded-2xl rounded-bl-sm border border-kb-danger/40 bg-kb-danger/10 px-4 py-3 text-sm text-red-200 leading-relaxed">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-kb-danger mb-1">
                          Assistant Unavailable
                        </p>
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                const isSpeakingThis = speaking && speakingId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className="flex items-start gap-2.5 animate-fade-up"
                  >
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-kb-primary/40 bg-kb-primary/15 text-kb-primary">
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="max-w-[84%] rounded-2xl rounded-bl-sm border border-kb-border bg-kb-surface px-4 py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-kb-primary">
                          Verified · {msg.matchLabel || matchTitle || matchId}
                        </span>
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() => handleSpeakToggle(msg)}
                            className="inline-flex items-center gap-1 rounded-md border border-kb-border bg-kb-card px-2 py-0.5 text-[11px] font-medium text-kb-secondary hover:text-kb-primary hover:border-kb-primary/40 transition-colors"
                          >
                            {isSpeakingThis ? (
                              <>
                                <VolumeX className="h-3 w-3" aria-hidden="true" />
                                Stop
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3 w-3" aria-hidden="true" />
                                Listen
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      <p className="text-sm text-kb-text leading-relaxed">{msg.text}</p>
                    </div>
                  </div>
                );
              })}

              {loading && (
                <div
                  className="flex items-start gap-2.5 animate-fade-up"
                  role="status"
                  aria-label="AI is verifying match statistics"
                >
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-kb-primary/40 bg-kb-primary/15 text-kb-primary">
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="rounded-2xl rounded-bl-sm border border-kb-border bg-kb-surface px-4 py-3 flex items-center gap-2">
                    <span className="text-xs text-kb-secondary">
                      Checking verified data for {matchTitle || matchId}
                    </span>
                    <span className="inline-flex gap-1" aria-hidden="true">
                      <span className="h-1.5 w-1.5 rounded-full bg-kb-primary animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="h-1.5 w-1.5 rounded-full bg-kb-primary animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="h-1.5 w-1.5 rounded-full bg-kb-primary animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={endRef} />
        </div>

        {/* Quick suggestions strip when chatting */}
        {messages.length > 0 && (
          <div className="flex gap-2 overflow-x-auto px-4 py-2.5 border-t border-kb-border/60 bg-kb-card/80">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => submitQuestion(q)}
                className="shrink-0 rounded-full border border-kb-border bg-kb-surface/60 px-3 py-1 text-[11px] font-medium text-kb-secondary hover:border-kb-primary/60 hover:text-kb-primary transition-colors disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-kb-border p-4 bg-kb-card space-y-2">
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={300}
              placeholder={`Ask about ${matchTitle || 'this live match'}...`}
              aria-label="Ask a question about the selected live match"
              disabled={loading || !matchId}
              className="flex-1 min-w-0 rounded-xl border border-kb-border bg-kb-bg px-4 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-primary focus:outline-none focus:ring-1 focus:ring-kb-primary/40"
            />
            <Button
              type="button"
              variant={listening ? 'danger' : 'secondary'}
              onClick={listening ? stopListening : startListening}
              disabled={loading || !matchId}
              aria-pressed={listening}
              aria-label={listening ? 'Stop voice input' : 'Ask using microphone'}
              title={
                voiceSupported
                  ? 'Voice-based Ask the Match'
                  : 'Voice input unsupported in this browser'
              }
              className="shrink-0 px-3"
            >
              {listening ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
            <Button
              type="submit"
              disabled={loading || !matchId || question.trim().length < 3}
              className="shrink-0"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ask</span>
            </Button>
          </form>

          {listening && (
            <p role="status" className="text-xs text-kb-primary animate-pulse">
              Listening... speak your match question clearly.
            </p>
          )}
          {voiceError && (
            <p role="alert" className="text-xs text-kb-gold">
              {voiceError}
            </p>
          )}
        </div>
      </Card>
    </section>
  );
}

export default AskMatchPanel;
