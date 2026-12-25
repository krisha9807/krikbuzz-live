import { Link, useNavigate } from 'react-router-dom';
import { Calendar, KeyRound, LogOut, ShieldCheck, Trophy, User } from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import { UserAvatar } from '../components/BroadcastUI';
import { useAuth } from '../context/AuthContext';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const isAdmin = user?.role === 'admin';

  return (
    <div className="mx-auto max-w-2xl space-y-6 animate-fade-up">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
          Account
        </p>
        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-kb-text">
          Profile &amp; Access
        </h1>
        <p className="mt-1 text-sm text-kb-secondary">
          Authenticated session verified by the Krikbuzz Live API.
        </p>
      </div>

      <Card className="p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-kb-border pb-5">
          <div className="flex items-center gap-4 min-w-0">
            <UserAvatar name={user?.name || 'Fan'} size="md" accent />
            <div className="min-w-0">
              <p className="truncate font-display text-xl font-bold text-kb-text">
                {user?.name}
              </p>
              <p className="truncate text-sm text-kb-secondary">{user?.email}</p>
            </div>
          </div>
          <StatusBadge
            status={isAdmin ? 'gold' : 'live'}
            label={isAdmin ? 'Admin Role' : 'Fan Role'}
          />
        </div>

        <dl className="grid gap-4 sm:grid-cols-2 text-sm">
          <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-4">
            <dt className="flex items-center gap-1.5 text-xs text-kb-secondary">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Account ID
            </dt>
            <dd className="mt-1.5 font-mono text-xs text-kb-text break-all">
              {user?.id || '—'}
            </dd>
          </div>
          <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-4">
            <dt className="flex items-center gap-1.5 text-xs text-kb-secondary">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Assigned Role
            </dt>
            <dd className={`mt-1.5 font-display font-bold uppercase ${isAdmin ? 'text-kb-gold' : 'text-kb-primary'}`}>
              {user?.role || '—'}
            </dd>
          </div>
          <div className="rounded-xl border border-kb-border bg-kb-surface/50 p-4 sm:col-span-2">
            <dt className="flex items-center gap-1.5 text-xs text-kb-secondary">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              Member Since
            </dt>
            <dd className="mt-1.5 text-kb-text tabular-nums">
              {user?.createdAt
                ? new Date(user.createdAt).toLocaleString()
                : '—'}
            </dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-kb-border pt-5">
          <div className="flex flex-wrap gap-2">
            {isAdmin ? (
              <Link to="/admin">
                <Button variant="gold" size="sm">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Open Admin Console
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/predictions">
                  <Button variant="secondary" size="sm">
                    <User className="h-4 w-4" aria-hidden="true" />
                    My Predictions
                  </Button>
                </Link>
                <Link to="/leaderboard">
                  <Button variant="ghost" size="sm">
                    <Trophy className="h-4 w-4" aria-hidden="true" />
                    Leaderboard
                  </Button>
                </Link>
              </>
            )}
          </div>
          <Button variant="danger" size="sm" onClick={handleLogout}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default ProfilePage;
