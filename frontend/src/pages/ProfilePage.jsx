import { useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import Button from '../components/Button';
import StatusBadge from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';

export function ProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-kb-text">Account Profile</h1>
        <p className="mt-1 text-sm text-kb-secondary">
          Authenticated session verified by Krikbuzz Live API.
        </p>
      </div>

      <Card className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-kb-border pb-4">
          <div>
            <p className="text-lg font-semibold text-kb-text">{user?.name}</p>
            <p className="text-sm text-kb-secondary">{user?.email}</p>
          </div>
          <StatusBadge
            status="online"
            label={user?.role === 'admin' ? 'Admin Role' : 'Fan Role'}
          />
        </div>

        <dl className="grid gap-4 sm:grid-cols-2 text-sm">
          <div>
            <dt className="text-kb-secondary">Account ID</dt>
            <dd className="mt-1 font-mono text-xs text-kb-text break-all">
              {user?.id || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-kb-secondary">Assigned Role</dt>
            <dd className="mt-1 font-medium uppercase text-kb-accent">
              {user?.role || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-kb-secondary">Joined</dt>
            <dd className="mt-1 text-kb-text">
              {user?.createdAt
                ? new Date(user.createdAt).toLocaleString()
                : '—'}
            </dd>
          </div>
        </dl>

        <div className="flex justify-end border-t border-kb-border pt-4">
          <Button variant="secondary" onClick={handleLogout}>
            Sign Out
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default ProfilePage;
