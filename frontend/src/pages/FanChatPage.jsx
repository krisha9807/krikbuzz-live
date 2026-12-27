import { MessageSquare } from 'lucide-react';
import ChatPanel from '../components/ChatPanel';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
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
            Real-time chat scoped to an active live cricket match with Gemini AI moderation.
          </p>
        </div>
        <StatusBadge
          status={match && wsStatus === 'live' ? 'live' : 'planned'}
          label={match ? 'LIVE ROOM' : 'NO LIVE MATCH'}
        />
      </div>

      {!match ? (
        <EmptyState
          icon={MessageSquare}
          title="No live cricket matches currently."
          description="Fan chat opens automatically whenever a real live cricket match is running."
        />
      ) : (
        <ChatPanel matchId={match.slug} lastChatMessage={lastChatMessage} />
      )}
    </div>
  );
}

export default FanChatPage;
