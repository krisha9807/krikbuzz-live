import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  BellOff,
  ChevronDown,
  Download,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Radio,
  Shield,
  Sparkles,
  Target,
  Trophy,
  User,
  WifiOff,
  X,
} from 'lucide-react';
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
import { UserAvatar } from './BroadcastUI';
import Button from './Button';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/match', label: 'Live Match', icon: Radio },
  { to: '/commentary', label: 'Commentary', icon: Mic },
  { to: '/predictions', label: 'Predictions', icon: Target },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/chat', label: 'Fan Chat', icon: MessageSquare },
  { to: '/ask', label: 'Ask Match AI', icon: Sparkles },
];

export function Layout({ children }) {
  const { isAuthenticated, isAdmin, user, logout } = useAuth();
  const { match, wsStatus, lastSeq, isOnline, usingCachedData, lastSyncedAt } =
    useMatchStream();
  const { pushToast } = useToast();
  const { canInstall, promptInstall } = useInstallPrompt();
  const navigate = useNavigate();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  const [alertsOn, setAlertsOn] = useState(() =>
    isNotificationsSupported() &&
    Notification.permission === 'granted' &&
    getWicketAlertPreference()
  );

  // Close menus on route change
  useEffect(() => {
    setMenuOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  // Escape & outside-click close
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setProfileOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    setProfileOpen(false);
    navigate('/login');
  };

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
      pushToast({
        tone: 'info',
        title: 'Wicket Alerts',
        message: 'Wicket push notifications muted.',
      });
      return;
    }
    const perm = await requestWicketNotificationPermission();
    if (perm === 'granted') {
      setAlertsOn(true);
      pushToast({
        tone: 'success',
        title: 'Wicket Alerts Enabled',
        message: 'You will get a single push alert whenever a wicket falls.',
      });
    } else {
      setAlertsOn(false);
      pushToast({
        tone: 'warning',
        title: 'Permission Needed',
        message: 'Notification permission was denied in browser settings.',
      });
    }
  };

  const isAuthPage = location.pathname === '/login' || location.pathname === '/signup';

  const wsBadge =
    wsStatus === 'live'
      ? { dot: 'bg-kb-primary animate-pulse-dot', text: `LIVE #${lastSeq}`, cls: 'border-kb-primary/35 text-kb-primary bg-kb-primary/10' }
      : wsStatus === 'replaying' || wsStatus === 'connecting' || wsStatus === 'reconnecting'
        ? { dot: 'bg-kb-gold animate-pulse', text: 'SYNCING', cls: 'border-kb-gold/35 text-kb-gold bg-kb-gold/10' }
        : { dot: 'bg-kb-danger', text: 'OFFLINE', cls: 'border-kb-danger/35 text-kb-danger bg-kb-danger/10' };

  const sidebarLinkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all ${
      isActive
        ? 'bg-kb-primary/12 text-kb-primary border border-kb-primary/30'
        : 'text-kb-secondary hover:text-kb-text hover:bg-kb-surface/70 border border-transparent'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-kb-bg text-kb-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-kb-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-kb-on-primary"
      >
        Skip to main content
      </a>

      {/* Broadcast Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-kb-border bg-kb-bg/90 backdrop-blur-md">
        <div className="flex h-full items-center justify-between gap-3 px-4 lg:px-6">
          {/* Left: Brand & Mobile Menu Toggle */}
          <div className="flex items-center gap-3 min-w-0">
            {!isAuthPage && (
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-drawer"
                aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="inline-flex lg:hidden items-center justify-center rounded-xl border border-kb-border bg-kb-card p-2 text-kb-text hover:border-kb-primary/50"
              >
                {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            )}

            <Link to="/" className="flex items-center gap-2.5 shrink-0 focus-visible:rounded-xl">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-kb-primary text-kb-on-primary font-display text-sm font-extrabold tracking-tight"
              >
                KB
              </span>
              <div className="leading-none">
                <p className="font-display text-base font-extrabold tracking-tight text-kb-text">
                  Krikbuzz <span className="text-kb-primary">Live</span>
                </p>
                <p className="hidden text-[10px] font-medium uppercase tracking-widest text-kb-secondary sm:block mt-0.5">
                  Match Centre
                </p>
              </div>
            </Link>
          </div>

          {/* Center: Compact Live Match Ticker (Desktop) */}
          {match && !isAuthPage && (
            <Link
              to="/match"
              className="hidden md:flex items-center gap-3 rounded-full border border-kb-border bg-kb-card px-4 py-1.5 text-xs hover:border-kb-primary/40 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-kb-primary">
                <span className="h-1.5 w-1.5 rounded-full bg-kb-primary animate-pulse-dot" aria-hidden="true" />
                {match.teams?.[match.battingTeam]?.shortName || 'LIVE'}
              </span>
              <span className="font-display font-bold text-kb-text tabular-nums">
                {match.currentScore}/{match.wickets}
              </span>
              <span className="text-kb-secondary tabular-nums">
                ({match.overs} ov)
              </span>
            </Link>
          )}

          {/* Right: Live Badge, Alerts, PWA Install, Profile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/match"
              title={`WebSocket status: ${wsStatus}, last seq #${lastSeq}`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono font-semibold ${wsBadge.cls}`}
            >
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${wsBadge.dot}`} />
              <span>{wsBadge.text}</span>
            </Link>

            {canInstall && (
              <Button
                variant="secondary"
                size="sm"
                onClick={promptInstall}
                className="hidden sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Install
              </Button>
            )}

            <button
              type="button"
              onClick={handleToggleAlerts}
              aria-pressed={alertsOn}
              aria-label={alertsOn ? 'Mute wicket notifications' : 'Enable wicket notifications'}
              title={alertsOn ? 'Wicket alerts on (click to mute)' : 'Enable wicket alerts'}
              className={`hidden sm:inline-flex items-center justify-center rounded-xl border p-2 transition-colors ${
                alertsOn
                  ? 'border-kb-primary/40 bg-kb-primary/15 text-kb-primary'
                  : 'border-kb-border bg-kb-card text-kb-secondary hover:text-kb-text hover:border-kb-primary/40'
              }`}
            >
              {alertsOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {isAuthenticated ? (
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileOpen((p) => !p)}
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-2 rounded-xl border border-kb-border bg-kb-card px-2 py-1.5 text-sm hover:border-kb-primary/40 transition-colors"
                >
                  <UserAvatar name={user?.name} size="xs" accent={isAdmin} />
                  <span className="hidden sm:inline max-w-[96px] truncate font-medium text-kb-text">
                    {user?.name?.split(' ')[0]}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-kb-secondary" aria-hidden="true" />
                </button>

                {profileOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-56 rounded-2xl border border-kb-border bg-kb-card p-2 shadow-card animate-fade-up"
                  >
                    <div className="px-3 py-2 border-b border-kb-border mb-1">
                      <p className="text-sm font-semibold text-kb-text truncate">{user?.name}</p>
                      <p className="text-xs text-kb-secondary truncate">{user?.email}</p>
                      <span className={`mt-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${isAdmin ? 'bg-kb-gold/15 text-kb-gold' : 'bg-kb-primary/15 text-kb-primary'}`}>
                        {user?.role}
                      </span>
                    </div>
                    <Link
                      to="/profile"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-kb-secondary hover:bg-kb-surface hover:text-kb-text"
                    >
                      <User className="h-4 w-4" aria-hidden="true" />
                      Account Profile
                    </Link>
                    {isAdmin && (
                      <Link
                        to="/admin"
                        role="menuitem"
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-kb-gold hover:bg-kb-surface"
                      >
                        <Shield className="h-4 w-4" aria-hidden="true" />
                        Admin Dashboard
                      </Link>
                    )}
                    <Link
                      to="/status"
                      role="menuitem"
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-kb-secondary hover:bg-kb-surface hover:text-kb-text"
                    >
                      <Activity className="h-4 w-4" aria-hidden="true" />
                      System Status
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-kb-danger hover:bg-kb-danger/10"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link to="/login">
                  <Button variant="ghost" size="sm">Login</Button>
                </Link>
                <Link to="/signup">
                  <Button size="sm">Sign Up</Button>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Offline Cached Scorecard Banner */}
      {(!isOnline || usingCachedData) && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-kb-gold/35 bg-kb-gold/10 px-4 py-2 text-xs text-kb-gold"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            <strong>Offline Scorecard:</strong> Showing cached match data
            {lastSyncedAt ? ` (last synced ${new Date(lastSyncedAt).toLocaleTimeString()})` : ''}.
          </span>
        </div>
      )}

      {/* Mobile Slide-Down Drawer */}
      {menuOpen && !isAuthPage && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="relative flex h-full w-72 max-w-[85vw] flex-col border-r border-kb-border bg-kb-card p-4 shadow-card"
          >
            <div className="flex items-center justify-between pb-4 border-b border-kb-border">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-kb-primary text-kb-on-primary font-display text-xs font-extrabold">
                  KB
                </span>
                <span className="font-display font-bold text-kb-text">Krikbuzz Live</span>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-kb-secondary hover:text-kb-text hover:bg-kb-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className={sidebarLinkClass}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}

              <div className="pt-3 mt-3 border-t border-kb-border space-y-1">
                <NavLink to="/status" className={sidebarLinkClass}>
                  <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
                  System Status
                </NavLink>
                {isAuthenticated && isAdmin && (
                  <NavLink to="/admin" className={sidebarLinkClass}>
                    <Shield className="h-4 w-4 shrink-0 text-kb-gold" aria-hidden="true" />
                    <span>Admin Console</span>
                  </NavLink>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-kb-border space-y-2">
              <button
                type="button"
                onClick={handleToggleAlerts}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-kb-border bg-kb-surface px-3 py-2 text-xs font-medium text-kb-text"
              >
                {alertsOn ? <Bell className="h-3.5 w-3.5 text-kb-primary" /> : <BellOff className="h-3.5 w-3.5" />}
                {alertsOn ? 'Wicket Alerts On' : 'Enable Wicket Alerts'}
              </button>
              {!isAuthenticated ? (
                <div className="grid grid-cols-2 gap-2">
                  <Link to="/login">
                    <Button variant="secondary" size="sm" className="w-full">Login</Button>
                  </Link>
                  <Link to="/signup">
                    <Button size="sm" className="w-full">Sign Up</Button>
                  </Link>
                </div>
              ) : (
                <Button variant="danger" size="sm" className="w-full" onClick={handleLogout}>
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              )}
            </div>
          </nav>
        </div>
      )}

      {/* Main Body Shell: Persistent Desktop Sidebar + Content */}
      <div className="flex flex-1 min-h-0">
        {!isAuthPage && (
          <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-kb-border bg-kb-card/60 sticky top-16 h-[calc(100vh-4rem)]">
            <nav aria-label="Sidebar navigation" className="flex-1 space-y-1 p-3 overflow-y-auto">
              <p className="px-3 pb-1.5 pt-2 text-[10px] font-bold uppercase tracking-widest text-kb-secondary">
                Match Centre
              </p>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className={sidebarLinkClass}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </NavLink>
                );
              })}

              <div className="pt-4 mt-4 border-t border-kb-border space-y-1">
                <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-kb-secondary">
                  Platform
                </p>
                <NavLink to="/status" className={sidebarLinkClass}>
                  <Activity className="h-4 w-4 shrink-0" aria-hidden="true" />
                  System Status
                </NavLink>
                {isAuthenticated && (
                  <NavLink to="/profile" className={sidebarLinkClass}>
                    <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Profile
                  </NavLink>
                )}
                {isAuthenticated && isAdmin && (
                  <NavLink to="/admin" className={sidebarLinkClass}>
                    <Shield className="h-4 w-4 shrink-0 text-kb-gold" aria-hidden="true" />
                    Admin Dashboard
                  </NavLink>
                )}
              </div>
            </nav>

            {match && (
              <div className="p-3 border-t border-kb-border">
                <Link
                  to="/match"
                  className="block rounded-xl border border-kb-border bg-kb-surface/60 p-3 hover:border-kb-primary/40 transition-colors"
                >
                  <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                    <span className="text-kb-primary inline-flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-kb-primary animate-pulse-dot" />
                      Live Now
                    </span>
                    <span className="font-mono text-kb-secondary">#{lastSeq}</span>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-kb-text truncate">
                    {match.teams?.home?.shortName || 'IND'} vs {match.teams?.away?.shortName || 'AUS'}
                  </p>
                  <p className="mt-0.5 font-display text-lg font-extrabold text-kb-text tabular-nums">
                    {match.currentScore}/{match.wickets}{' '}
                    <span className="text-xs font-normal text-kb-secondary">({match.overs})</span>
                  </p>
                </Link>
              </div>
            )}
          </aside>
        )}

        <main
          id="main-content"
          className={`flex-1 min-w-0 ${
            isAuthPage
              ? 'w-full'
              : 'mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 animate-fade-up'
          }`}
        >
          {children}
        </main>
      </div>

      {!isAuthPage && (
        <footer className="border-t border-kb-border bg-kb-bg">
          <div className="flex flex-col items-center justify-between gap-2 px-6 py-4 text-[11px] text-kb-secondary sm:flex-row">
            <p>Krikbuzz Live — Real-Time Cricket Match Centre</p>
            <div className="flex items-center gap-4">
              <Link to="/status" className="hover:text-kb-primary transition-colors">
                System Status
              </Link>
              <span>WebSocket · MongoDB · Gemini AI</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}

export default Layout;
