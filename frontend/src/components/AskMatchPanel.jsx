import { useState } from 'react';
import Card from './Card';
import Button from './Button';
import LoadingSpinner from './LoadingSpinner';
import ErrorState from './ErrorState';
import { askTheMatch } from '../services/api';
import { useVoiceInput } from '../hooks/useVoiceInput';

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What is the current run rate?',
  'How many extras have been bowled?',
  'What happened on the last ball?',
];

export function AskMatchPanel({ matchId = 'demo' }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [askedQuestion, setAskedQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
      if (error) setError('');
    },
  });

  const submitQuestion = async (rawQuestion) => {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 3) {
      setError('Please enter a question of at least 3 characters.');
      return;
    }

    setLoading(true);
    setError('');
    setAskedQuestion(trimmed);
    setQuestion(trimmed);
    try {
      const data = await askTheMatch(matchId, trimmed);
      setAnswer(data?.answer || 'No answer available.');
    } catch (err) {
      setAnswer('');
      setError(err.message || 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitQuestion(question);
  };

  return (
    <section aria-labelledby="ask-match-heading" className="space-y-4">
      <div>
        <h2 id="ask-match-heading" className="text-xl font-semibold text-kb-text">
          Ask the Match
        </h2>
        <p className="text-xs text-kb-secondary">
          Database-grounded Q&amp;A powered by verified MongoDB stats and Gemini formatting.
        </p>
      </div>

      <Card className="space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              if (error) setError('');
            }}
            maxLength={300}
            placeholder="Ask e.g. Who is the top scorer?"
            aria-label="Ask a question about the match"
            disabled={loading}
            className="flex-1 rounded-lg border border-kb-border bg-kb-bg px-3.5 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-accent focus:outline-none"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={listening ? stopListening : startListening}
            disabled={loading}
            aria-pressed={listening}
            aria-label={listening ? 'Stop voice input' : 'Ask using microphone'}
            title={
              voiceSupported
                ? 'Voice-based Ask the Match'
                : 'Voice input unsupported in this browser'
            }
          >
            {listening ? 'Stop Mic' : 'Voice'}
          </Button>
          <Button type="submit" disabled={loading || question.trim().length < 3}>
            {loading ? 'Checking stats...' : 'Ask Match'}
          </Button>
        </form>

        {listening && (
          <p role="status" className="text-xs text-kb-accent animate-pulse">
            Listening... speak your match question clearly.
          </p>
        )}
        {voiceError && (
          <p role="alert" className="text-xs text-amber-300">
            {voiceError}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => submitQuestion(q)}
              className="rounded-full border border-kb-border bg-kb-bg/60 px-3 py-1 text-xs text-kb-secondary hover:border-kb-accent hover:text-kb-accent transition-colors disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {loading && <LoadingSpinner label="Verifying stats from MongoDB..." />}
        {error && <ErrorState title="Question error" message={error} />}

        {!loading && answer && (
          <div className="rounded-xl border border-kb-primary/40 bg-kb-primary/10 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-kb-accent">
                Verified Match Answer
              </p>
              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => (speaking ? stopSpeaking() : speak(answer))}
                  className="rounded-md border border-kb-primary/40 bg-kb-card px-2.5 py-1 text-[11px] font-medium text-kb-accent hover:bg-kb-primary/20"
                >
                  {speaking ? 'Stop Audio' : 'Read Aloud'}
                </button>
              )}
            </div>
            {askedQuestion && (
              <p className="text-xs text-kb-secondary">Q: {askedQuestion}</p>
            )}
            <p className="text-sm text-kb-text leading-relaxed">{answer}</p>
          </div>
        )}
      </Card>
    </section>
  );
}

export default AskMatchPanel;
