import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Card from './Card';
import Button from './Button';
import LoadingSpinner from './LoadingSpinner';

export function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, user, initializing } = useAuth();
  const location = useLocation();

  if (initializing) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoadingSpinner label="Verifying your session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(user?.role)) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <Card className="text-center space-y-4">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-red-400">
            403 — Access Denied
          </p>
          <h1 className="text-2xl font-bold text-kb-text">
            Restricted Area
          </h1>
          <p className="text-sm text-kb-secondary">
            Your account role ({user?.role}) does not have permission to view
            this page.
          </p>
          <div className="flex justify-center pt-2">
            <Link to="/">
              <Button>Return to Match Centre</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return children;
}

export default ProtectedRoute;
