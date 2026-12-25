import ChatPanel from '../components/ChatPanel';
import StatusBadge from '../components/StatusBadge';
import { useMatchStream } from '../context/MatchStreamContext';

export function FanChatPage() {
  const { match, lastChatMessage, wsStatus } = useMatchStream();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-kb-text">Fan Chat</h1>
          <p className="mt-1 text-sm text-kb-secondary">
            Real-time match-specific fan chat protected by rate limiting and Gemini AI moderation.
          </p>
        </div>
        <StatusBadge
          status={wsStatus === 'live' ? 'online' : 'loading'}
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
