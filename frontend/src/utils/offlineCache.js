const cacheKey = (matchId) => `kb_offline_snapshot_${matchId}`;

export const saveOfflineSnapshot = (matchId, { match, balls = [], lastSeq = 0 }) => {
  if (!matchId || !match) return false;
  try {
    const payload = {
      match,
      balls: balls.slice(-60),
      lastSeq,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(cacheKey(matchId), JSON.stringify(payload));
    return true;
  } catch (_err) {
    return false;
  }
};

export const loadOfflineSnapshot = (matchId) => {
  if (!matchId) return null;
  try {
    const raw = localStorage.getItem(cacheKey(matchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.match) return null;
    return parsed;
  } catch (_err) {
    return null;
  }
};
