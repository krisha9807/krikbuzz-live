import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'kb_auth_token';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({
  baseURL,
  timeout: 12000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalizedError = {
      status: error.response?.status ?? null,
      code: error.response?.data?.error?.code || error.code || 'NETWORK_ERROR',
      message:
        error.response?.data?.error?.message ||
        error.message ||
        'Live cricket data temporarily unavailable.',
      details: error.response?.data?.error?.details || [],
      requestId: error.response?.headers?.['x-request-id'] || null,
    };
    return Promise.reject(normalizedError);
  }
);

export const checkHealth = async () => {
  const { data } = await api.get('/health');
  return data;
};

export const signupUser = async ({ name, email, password }) => {
  const { data } = await api.post('/auth/signup', { name, email, password });
  return data;
};

export const loginUser = async ({ email, password }) => {
  const { data } = await api.post('/auth/login', { email, password });
  return data;
};

export const fetchCurrentUser = async () => {
  const { data } = await api.get('/auth/me');
  return data;
};

export const verifyAdminAccess = async () => {
  const { data } = await api.get('/auth/admin-check');
  return data;
};

export const fetchLiveCricketMatches = async () => {
  const { data } = await api.get('/cricket/live');
  return data;
};

export const fetchLiveCricketMatchDetail = async (slug) => {
  const { data } = await api.get(
    `/cricket/matches/${encodeURIComponent(slug)}`
  );
  return data;
};

export const generateLiveCommentary = async (slug) => {
  const { data } = await api.post(
    `/cricket/matches/${encodeURIComponent(slug)}/commentary`,
    {},
    { timeout: 30000 }
  );
  return data;
};

export const fetchChatMessages = async (matchId, { limit = 20, before } = {}) => {
  const params = { limit };
  if (before) params.before = before;
  const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}/chat`, {
    params,
  });
  return data;
};

export const sendChatMessage = async (matchId, text) => {
  const { data } = await api.post(
    `/matches/${encodeURIComponent(matchId)}/chat`,
    { text },
    { timeout: 30000 }
  );
  return data;
};

export const askTheMatch = async (matchId, question) => {
  const { data } = await api.post(
    `/matches/${encodeURIComponent(matchId)}/ask`,
    { question },
    { timeout: 30000 }
  );
  return data;
};

export const fetchAdminOverview = async () => {
  const { data } = await api.get('/admin/overview');
  return data;
};

export const fetchAdminUsers = async () => {
  const { data } = await api.get('/admin/users');
  return data;
};

export const fetchPredictionWindow = async (matchId) => {
  const { data } = await api.get(
    `/matches/${encodeURIComponent(matchId)}/predictions/window`
  );
  return data;
};

export const submitPredictionApi = async (matchId, { roundKey, option }) => {
  const { data } = await api.post(
    `/matches/${encodeURIComponent(matchId)}/predictions`,
    { roundKey, option }
  );
  return data;
};

export const fetchMyPredictionsApi = async (matchId = 'all') => {
  const { data } = await api.get(
    `/matches/${encodeURIComponent(matchId)}/predictions/me`
  );
  return data;
};

export const fetchLeaderboardApi = async (matchId = 'global') => {
  const { data } = await api.get(
    `/matches/${encodeURIComponent(matchId)}/leaderboard`
  );
  return data;
};

export default api;
