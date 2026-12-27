import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'kb_auth_token';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = axios.create({
  baseURL,
  timeout: 10000,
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
        'Unable to reach the Krikbuzz Live API.',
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

export const fetchMatches = async () => {
  const { data } = await api.get('/matches');
  return data;
};

export const fetchMatchBallsSince = async (matchId, since = 0) => {
  const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}/balls`, {
    params: { since },
  });
  return data;
};

export const fetchPredictionWindow = async (matchId) => {
  const { data } = await api.get(
    `/matches/${encodeURIComponent(matchId)}/predictions/window`
  );
  return data;
};

export const submitPrediction = async (matchId, { innings, over, bucket }) => {
  const { data } = await api.post(
    `/matches/${encodeURIComponent(matchId)}/predictions`,
    { innings, over, bucket }
  );
  return data;
};

export const fetchLeaderboard = async (matchId) => {
  const { data } = await api.get(
    `/matches/${encodeURIComponent(matchId)}/leaderboard`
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
  const { data } = await api.post(`/matches/${encodeURIComponent(matchId)}/chat`, {
    text,
  });
  return data;
};

export const askTheMatch = async (matchId, question) => {
  const { data } = await api.post(`/matches/${encodeURIComponent(matchId)}/ask`, {
    question,
  });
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

export const simulateMatchAction = async (matchId, payload) => {
  const { data } = await api.post(
    `/matches/${encodeURIComponent(matchId)}/simulate`,
    payload
  );
  return data;
};

export const fetchInningsSummaries = async (matchId) => {
  const { data } = await api.get(
    `/matches/${encodeURIComponent(matchId)}/summary`
  );
  return data;
};

export const generateInningsSummaryApi = async (matchId, innings) => {
  const { data } = await api.post(
    `/matches/${encodeURIComponent(matchId)}/summary/generate`,
    innings ? { innings } : {}
  );
  return data;
};

export const fetchRealCricketMatches = async ({ date } = {}) => {
  const params = {};
  if (date) params.date = date;
  const { data } = await api.get('/cricket/matches', { params });
  return data;
};

export const fetchRealCricketMatchDetail = async (slug) => {
  const { data } = await api.get(
    `/cricket/matches/${encodeURIComponent(slug)}`
  );
  return data;
};

export default api;
