const SEEN_WICKETS_KEY = 'kb_seen_wicket_alerts';
const PREF_KEY = 'kb_wicket_alerts_enabled';

const readSeenSet = () => {
  try {
    const raw = sessionStorage.getItem(SEEN_WICKETS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch (_err) {
    return new Set();
  }
};

const writeSeenSet = (set) => {
  try {
    const trimmed = Array.from(set).slice(-100);
    sessionStorage.setItem(SEEN_WICKETS_KEY, JSON.stringify(trimmed));
  } catch (_err) {
    // Ignore storage issues
  }
};

export const isNotificationsSupported = () =>
  typeof window !== 'undefined' && 'Notification' in window;

export const getWicketAlertPreference = () => {
  try {
    return localStorage.getItem(PREF_KEY) === 'true';
  } catch (_err) {
    return false;
  }
};

export const setWicketAlertPreference = (enabled) => {
  try {
    localStorage.setItem(PREF_KEY, enabled ? 'true' : 'false');
  } catch (_err) {
    // Ignore storage issues
  }
};

export const requestWicketNotificationPermission = async () => {
  if (!isNotificationsSupported()) {
    return 'unsupported';
  }
  const permission = await Notification.requestPermission();
  setWicketAlertPreference(permission === 'granted');
  return permission;
};

/**
 * Deduplicated wicket push notification helper.
 * Guarantees each (matchId, seq) wicket triggers AT MOST ONE browser notification.
 */
export const notifyWicketFall = async (ball, { forceCheckOnly = false } = {}) => {
  if (!ball || !ball.wicket) return false;

  const dedupeKey = `${ball.matchId}:${ball.seq}`;
  const seen = readSeenSet();
  if (seen.has(dedupeKey)) {
    return false; // Duplicate prevented!
  }

  seen.add(dedupeKey);
  writeSeenSet(seen);

  if (forceCheckOnly) return true;
  if (!isNotificationsSupported() || !getWicketAlertPreference()) return false;
  if (Notification.permission !== 'granted') return false;

  const title = `WICKET! ${ball.oversDisplay} — ${ball.scoreAfter?.currentScore ?? 0}/${ball.scoreAfter?.wickets ?? 0}`;
  const body = `${ball.batter} out (${ball.wicketType || 'dismissed'}) off ${ball.bowler}.`;
  const options = {
    body,
    tag: dedupeKey, // OS-level deduplication too
    icon: '/icons/icon.svg',
    badge: '/icons/icon.svg',
    renotify: false,
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    // Fallback to Notification constructor
    // eslint-disable-next-line no-new
    new Notification(title, options);
    return true;
  } catch (_err) {
    return false;
  }
};
