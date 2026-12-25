import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import Card from '../components/Card';
import Button from '../components/Button';
import PasswordInput from '../components/PasswordInput';
import ErrorState from '../components/ErrorState';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const PERKS = [
  {
    icon: Trophy,
    text: 'Compete on the live match prediction leaderboard after every over.',
  },
  {
    icon: MessageSquare,
    text: 'React in real time with Gemini-moderated match fan chat.',
  },
  {
    icon: Sparkles,
    text: 'Ask database-grounded questions with voice input and read-aloud.',
  },
  {
    icon: CheckCircle2,
    text: 'Get instant wicket alerts and offline-ready cached scorecards.',
  },
];

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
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
    const trimmedName = form.name.trim();
    const trimmedEmail = form.email.trim();

    if (trimmedName.length < 2 || trimmedName.length > 60) {
      errors.name = 'Name must be between 2 and 60 characters.';
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (form.password.length < 8) {
      errors.password = 'Password must be at least 8 characters long.';
    } else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      errors.password = 'Password must contain at least one letter and one number.';
    }
    if (form.confirmPassword !== form.password) {
      errors.confirmPassword = 'Passwords do not match.';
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
      await signup({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      navigate('/profile', { replace: true });
    } catch (err) {
      if (Array.isArray(err.details) && err.details.length > 0) {
        const mapped = {};
        err.details.forEach((item) => {
          mapped[item.field] = item.message;
        });
        setFieldErrors(mapped);
      }
      setApiError(err.message || 'Unable to create your account.');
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
          <span className="inline-flex items-center gap-2 rounded-full border border-kb-gold/35 bg-kb-gold/10 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-kb-gold">
            Join the Crowd
          </span>
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-kb-text leading-tight">
            Play every over with live fans.
          </h2>
          <p className="text-sm text-kb-secondary leading-relaxed">
            Create your free fan profile to submit predictions, chat safely during live matches, and follow AI-powered ball commentary.
          </p>
        </div>

        <ul className="relative space-y-3.5 max-w-md">
          {PERKS.map((perk) => {
            const Icon = perk.icon;
            return (
              <li
                key={perk.text}
                className="flex items-start gap-3.5 rounded-2xl border border-kb-border bg-kb-card/85 p-4 backdrop-blur"
              >
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-kb-primary/30 bg-kb-primary/10 text-kb-primary">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="text-sm text-kb-text leading-snug pt-0.5">{perk.text}</p>
              </li>
            );
          })}
        </ul>

        <div className="relative flex items-center gap-2 text-xs text-kb-secondary">
          <ShieldCheck className="h-4 w-4 text-kb-primary" aria-hidden="true" />
          Admin privileges are strictly managed server-side — all signups default to Fan.
        </div>
      </div>

      {/* Right Signup Form */}
      <div className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6 animate-fade-up">
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-kb-primary">
              Get Started
            </p>
            <h1 className="font-display text-3xl font-extrabold text-kb-text">
              Create fan account
            </h1>
            <p className="text-sm text-kb-secondary">
              Join Krikbuzz Live for real-time match centres and fan interactions.
            </p>
          </div>

          <Card className="p-6 sm:p-7 space-y-5">
            {apiError && <ErrorState title="Sign up failed" message={apiError} />}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-sm font-medium text-kb-text">
                  Full Name
                </label>
                <input
                  id="signup-name"
                  name="name"
                  type="text"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="e.g. Aarav Sharma"
                  autoComplete="name"
                  aria-invalid={Boolean(fieldErrors.name)}
                  className={`w-full rounded-xl border bg-kb-bg px-4 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-primary focus:outline-none focus:ring-1 focus:ring-kb-primary/40 ${
                    fieldErrors.name ? 'border-kb-danger/70' : 'border-kb-border'
                  }`}
                />
                {fieldErrors.name && (
                  <p className="text-xs text-kb-danger">{fieldErrors.name}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-sm font-medium text-kb-text">
                  Email Address
                </label>
                <input
                  id="signup-email"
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
                id="signup-password"
                name="password"
                label="Password"
                value={form.password}
                onChange={handleChange}
                error={fieldErrors.password}
                placeholder="Min 8 chars, letter & number"
                autoComplete="new-password"
              />

              <PasswordInput
                id="signup-confirm"
                name="confirmPassword"
                label="Confirm Password"
                value={form.confirmPassword}
                onChange={handleChange}
                error={fieldErrors.confirmPassword}
                placeholder="Re-enter password"
                autoComplete="new-password"
              />

              <p className="rounded-xl border border-kb-border bg-kb-surface/50 px-3 py-2 text-xs text-kb-secondary">
                New accounts are automatically assigned the standard{' '}
                <span className="font-semibold text-kb-text">Fan</span> role.
              </p>

              <Button type="submit" disabled={submitting} size="lg" className="w-full">
                {submitting ? 'Creating account...' : (
                  <>
                    Create Account
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          </Card>

          <p className="text-center text-sm text-kb-secondary">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-kb-primary hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default SignupPage;
