import ChatPanel from '../components/ChatPanel';
import StatusBadge from '../components/StatusBadge';
import { useMatchStream } from '../context/MatchStreamContext';

export function FanChatPage() {
  const { match, lastChatMessage, wsStatus } = useMatchStream();

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
            Community
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
            Fan Chat
          </h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Real-time match-specific fan chat protected by rate limiting and Gemini AI moderation.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'live' : 'loading'}
          label={wsStatus === 'live' ? 'WS LIVE' : 'CONNECTING'}
        />
      </div>

      <ChatPanel
        matchId={match?.matchId || 'demo'}
        lastChatMessage={lastChatMessage}
      />
    </div>
  );
}

export default FanChatPage;
