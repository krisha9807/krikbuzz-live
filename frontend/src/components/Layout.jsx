import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useMatchStream } from '../context/MatchStreamContext';
import { useToast } from '../context/ToastContext';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import {
  getWicketAlertPreference,
  isNotificationsSupported,
  requestWicketNotificationPermission,
  setWicketAlertPreference,
} from '../utils/wicketNotifications';
import Button from './Button';

const PRIMARY_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/match', label: 'Live Match' },
  { to: '/commentary', label: 'Commentary' },
  { to: '/predictions', label: 'Predictions' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/chat', label: 'Fan Chat' },
  { to: '/ask', label: 'Ask Match' },
];

export function Layout({ children }) {
  const { isAuthenticated, isAdmin, user, logout } = useAuth();
  const { wsStatus, lastSeq, isOnline, usingCachedData, lastSyncedAt } =
    useMatchStream();
  const { pushToast } = useToast();
  const { canInstall, promptInstall } = useInstallPrompt();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [alertsOn, setAlertsOn] = useState(() =>
    isNotificationsSupported() &&
    Notification.permission === 'granted' &&
    getWicketAlertPreference()
  );

  const handleToggleAlerts = async () => {
    if (!isNotificationsSupported()) {
      pushToast({
        tone: 'warning',
        title: 'Wicket Alerts',
        message: 'Browser notifications are not supported on this device.',
      });
      return;
    }
    if (alertsOn) {
      setWicketAlertPreference(false);
      setAlertsOn(false);
      pushToast({ tone: 'info', title: 'Wicket Alerts', message: 'Wicket notifications muted.' });
      return;
    }
    const perm = await requestWicketNotificationPermission();
    if (perm === 'granted') {
      setAlertsOn(true);
      pushToast({
        tone: 'success',
        title: 'Wicket Alerts Enabled',
        message: 'You will receive a single alert whenever a wicket falls.',
      });
    } else {
      setAlertsOn(false);
      pushToast({
        tone: 'warning',
        title: 'Permission Needed',
        message: 'Notification permission was denied in your browser settings.',
      });
    }
  };

  // Close mobile menu on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Close mobile menu on Escape key
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/login');
  };

  const navLinkClass = ({ isActive }) =>
    `rounded-lg px-2.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-kb-card text-kb-accent border border-kb-border'
        : 'text-kb-secondary hover:text-kb-text border border-transparent'
    }`;

  const wsDotClass =
    wsStatus === 'live'
      ? 'bg-kb-accent'
      : wsStatus === 'replaying' || wsStatus === 'connecting' || wsStatus === 'reconnecting'
        ? 'bg-amber-300 animate-pulse'
        : 'bg-kb-secondary';

  return (
    <div className="min-h-screen flex flex-col bg-kb-bg text-kb-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-kb-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-kb-text"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b border-kb-border bg-kb-bg/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5 shrink-0 focus-visible:rounded-lg">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-kb-primary text-sm font-extrabold tracking-tight text-kb-text"
            >
              KB
            </span>
            <div className="leading-tight">
              <p className="text-base font-bold tracking-tight text-kb-text">
                Krikbuzz <span className="text-kb-accent">Live</span>
              </p>
              <p className="hidden text-[11px] text-kb-secondary sm:block">
                Match Centre
              </p>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden xl:flex items-center gap-1"
          >
            {PRIMARY_LINKS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
            {isAuthenticated && isAdmin && (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            )}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {canInstall && (
              <Button
                variant="secondary"
                onClick={promptInstall}
                className="hidden sm:inline-flex px-2.5 py-1 text-xs"
              >
                Install App
              </Button>
            )}
            <button
              type="button"
              onClick={handleToggleAlerts}
              aria-pressed={alertsOn}
              title={alertsOn ? 'Disable wicket notifications' : 'Enable wicket notifications'}
              className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                alertsOn
                  ? 'border-kb-accent/50 bg-kb-primary/20 text-kb-accent'
                  : 'border-kb-border bg-kb-card text-kb-secondary hover:text-kb-text'
              }`}
            >
              {alertsOn ? 'Alerts On' : 'Wicket Alerts'}
            </button>
            <Link
              to="/match"
              title={`WebSocket status: ${wsStatus}, last seq #${lastSeq}`}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-kb-border bg-kb-card px-2.5 py-1 text-[11px] font-mono text-kb-secondary hover:border-kb-accent/50"
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${wsDotClass}`} />
              <span>{wsStatus === 'live' ? `LIVE #${lastSeq}` : wsStatus.toUpperCase()}</span>
            </Link>

            <div className="hidden md:flex items-center gap-2">
              {isAuthenticated ? (
                <>
                  <NavLink to="/profile" className={navLinkClass}>
                    {user?.name?.split(' ')[0] || 'Profile'}
                    <span className="ml-1.5 rounded bg-kb-primary/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-kb-accent">
                      {user?.role}
                    </span>
                  </NavLink>
                  <Button
                    variant="secondary"
                    onClick={handleLogout}
                    className="px-3 py-1.5 text-xs"
                  >
                    Logout
                  </Button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={navLinkClass}>
                    Login
                  </NavLink>
                  <Link to="/signup">
                    <Button className="px-3.5 py-1.5 text-sm">Sign Up</Button>
                  </Link>
                </>
              )}
            </div>

            {/* Mobile / Tablet Menu Button */}
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-menu"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex xl:hidden items-center justify-center rounded-lg border border-kb-border bg-kb-card px-3 py-2 text-xs font-medium text-kb-text hover:border-kb-accent"
            >
              {menuOpen ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>

        {/* Collapsible Mobile / Tablet Drawer */}
        {menuOpen && (
          <nav
            id="mobile-nav-menu"
            aria-label="Mobile navigation"
            className="xl:hidden border-t border-kb-border bg-kb-card px-4 py-4 space-y-3"
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PRIMARY_LINKS.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
                  {item.label}
                </NavLink>
              ))}
              <NavLink to="/status" className={navLinkClass}>
                Status
              </NavLink>
              {isAuthenticated && isAdmin && (
                <NavLink to="/admin" className={navLinkClass}>
                  Admin
                </NavLink>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-kb-border pt-3">
              {isAuthenticated ? (
                <>
                  <NavLink to="/profile" className={navLinkClass}>
                    {user?.name || 'Profile'} ({user?.role})
                  </NavLink>
                  <Button
                    variant="secondary"
                    onClick={handleLogout}
                    className="px-3 py-1.5 text-xs"
                  >
                    Logout
                  </Button>
                </>
              ) : (
                <>
                  <Link to="/login">
                    <Button variant="secondary" className="px-4 py-1.5 text-sm">
                      Login
                    </Button>
                  </Link>
                  <Link to="/signup">
                    <Button className="px-4 py-1.5 text-sm">Sign Up</Button>
                  </Link>
                </>
              )}
            </div>
          </nav>
        )}
      </header>

      {(!isOnline || usingCachedData) && (
        <div
          role="status"
          className="border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-200"
        >
          <strong>Offline Scorecard:</strong> Showing cached match data
          {lastSyncedAt
            ? ` (last synced ${new Date(lastSyncedAt).toLocaleTimeString()})`
            : ''}
          . Live updates resume automatically when back online.
        </div>
      )}

      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
      >
        {children}
      </main>

      <footer className="border-t border-kb-border bg-kb-bg">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-kb-secondary sm:flex-row sm:px-6 lg:px-8">
          <p>Krikbuzz Live — Real-Time Cricket Match Centre</p>
          <div className="flex items-center gap-4">
            <Link to="/status" className="hover:text-kb-accent">
              System Status
            </Link>
            <span>React · Vite · Tailwind · Express · MongoDB · ws · Gemini</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default Layout;
