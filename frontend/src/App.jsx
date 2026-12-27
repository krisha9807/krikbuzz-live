import { BrowserRouter, Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { MatchStreamProvider } from './context/MatchStreamContext';
import HomePage from './pages/HomePage';
import LiveMatchPage from './pages/LiveMatchPage';
import RealMatchDetailPage from './pages/RealMatchDetailPage';
import CommentaryPage from './pages/CommentaryPage';
import PredictionsPage from './pages/PredictionsPage';
import LeaderboardPage from './pages/LeaderboardPage';
import FanChatPage from './pages/FanChatPage';
import AskMatchPage from './pages/AskMatchPage';
import SystemStatusPage from './pages/SystemStatusPage';
import SignupPage from './pages/SignupPage';
import LoginPage from './pages/LoginPage';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';
import NotFoundPage from './pages/NotFoundPage';

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <MatchStreamProvider>
            <BrowserRouter>
              <Layout>
                <Routes>
                  {/* 9 Core Phase 9 Pages */}
                  <Route path="/" element={<HomePage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/signup" element={<SignupPage />} />
                  <Route path="/match" element={<LiveMatchPage />} />
                  <Route path="/matches/:matchId" element={<LiveMatchPage />} />
                  <Route path="/cricket/:slug" element={<RealMatchDetailPage />} />
                  <Route path="/commentary" element={<CommentaryPage />} />
                  <Route path="/predictions" element={<PredictionsPage />} />
                  <Route path="/leaderboard" element={<LeaderboardPage />} />
                  <Route path="/chat" element={<FanChatPage />} />
                  <Route path="/ask" element={<AskMatchPage />} />

                  {/* Supporting Utility & Protected Pages */}
                  <Route path="/status" element={<SystemStatusPage />} />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute allowedRoles={['admin']}>
                        <AdminPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Layout>
            </BrowserRouter>
          </MatchStreamProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

export default App;
