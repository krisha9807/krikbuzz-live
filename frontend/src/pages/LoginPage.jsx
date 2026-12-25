import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Radio,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import PasswordInput from '../components/PasswordInput';
import ErrorState from '../components/ErrorState';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const HIGHLIGHTS = [
  {
    icon: Radio,
    title: 'Sub-second Live Feed',
    desc: 'Native WebSocket delivery with sequence replay on reconnect.',
  },
  {
    icon: Target,
    title: 'Next-Over Predictions',
    desc: 'Lock in run buckets before the over starts and climb standings.',
  },
  {
    icon: Trophy,
    title: 'Live Fan Leaderboard',
    desc: 'Deterministic rankings backed by MongoDB and broadcast live.',
  },
  {
    icon: Sparkles,
    title: 'Grounded Gemini AI',
    desc: 'Real-time commentary, moderated chat, and verified Q&A.',
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = location.state?.from?.pathname;

  const [form, setForm] = useState({ email: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    setApiError('');
  };

  const validate = () => {
    const errors = {};
    if (!EMAIL_REGEX.test(form.email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!form.password) {
      errors.password = 'Password is required.';
    }
    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setApiError('');

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login({
        email: form.email.trim(),
        password: form.password,
      });
      if (redirectTarget) {
        navigate(redirectTarget, { replace: true });
      } else {
        navigate(loggedInUser.role === 'admin' ? '/admin' : '/profile', {
          replace: true,
        });
      }
    } catch (err) {
      setApiError(err.message || 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] grid lg:grid-cols-2">
      {/* Left Broadcast Visual Panel (desktop) */}
      <div className="hidden lg:flex relative flex-col justify-between p-12 border-r border-kb-border bg-pitch-grid overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-kb-primary/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 h-72 w-72 rounded-full bg-kb-gold/6 blur-3xl"
        />

        <div className="relative space-y-4 max-w-md">
          <span className="inline-flex items-center gap-2 rounded-full border border-kb-primary/35 bg-kb-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-kb-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-kb-primary animate-pulse-dot" />
            Live Broadcast Centre
          </span>
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-kb-text leading-tight">
            Every delivery, live from the crease.
          </h2>
          <p className="text-sm text-kb-secondary leading-relaxed">
            Sign in to make next-over predictions, join moderated fan chat, and track verified real-time match insights.
          </p>
        </div>

        <div className="relative grid grid-cols-1 gap-3.5 max-w-md">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3.5 rounded-2xl border border-kb-border bg-kb-card/85 p-4 backdrop-blur"
              >
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-kb-primary/30 bg-kb-primary/10 text-kb-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold text-kb-text">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-xs text-kb-secondary leading-snug">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative flex items-center gap-2 text-xs text-kb-secondary">
          <ShieldCheck className="h-4 w-4 text-kb-primary" aria-hidden="true" />
          Protected with bcrypt hashing &amp; server-side JWT authorization.
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6 animate-fade-up">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
              Account Access
            </p>
            <h1 className="font-display text-3xl font-extrabold text-kb-text">
              Welcome back
            </h1>
            <p className="text-sm text-kb-secondary">
              Sign in to continue to Krikbuzz Live.
            </p>
          </div>

          <Card className="p-6 sm:p-7 space-y-5">
            {apiError && <ErrorState title="Sign in failed" message={apiError} />}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="block text-sm font-medium text-kb-text">
                  Email Address
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`w-full rounded-xl border bg-kb-bg px-4 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-primary focus:outline-none focus:ring-1 focus:ring-kb-primary/40 ${
                    fieldErrors.email ? 'border-kb-danger/70' : 'border-kb-border'
                  }`}
                />
                {fieldErrors.email && (
                  <p className="text-xs text-kb-danger">{fieldErrors.email}</p>
                )}
              </div>

              <PasswordInput
                id="login-password"
                name="password"
                label="Password"
                value={form.password}
                onChange={handleChange}
                error={fieldErrors.password}
                autoComplete="current-password"
              />

              <Button type="submit" disabled={submitting} size="lg" className="w-full">
                {submitting ? 'Signing in...' : (
                  <>
                    Sign In
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          </Card>

          <p className="text-center text-sm text-kb-secondary">
            New to Krikbuzz Live?{' '}
            <Link to="/signup" className="font-semibold text-kb-primary hover:underline">
              Create a fan account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;
