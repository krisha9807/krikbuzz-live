import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Card from '../components/Card';
import Button from '../components/Button';
import PasswordInput from '../components/PasswordInput';
import ErrorState from '../components/ErrorState';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
    <div className="mx-auto max-w-md py-6 sm:py-10">
      <Card className="p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5 text-center">
          <h1 className="text-2xl font-bold text-kb-text">Create Fan Account</h1>
          <p className="text-sm text-kb-secondary">
            Join Krikbuzz Live for live match centres and fan interactions.
          </p>
        </div>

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
              className={`w-full rounded-lg border bg-kb-bg px-3.5 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-accent focus:outline-none ${
                fieldErrors.name ? 'border-red-500/60' : 'border-kb-border'
              }`}
            />
            {fieldErrors.name && (
              <p className="text-xs text-red-400">{fieldErrors.name}</p>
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
              className={`w-full rounded-lg border bg-kb-bg px-3.5 py-2.5 text-sm text-kb-text placeholder:text-kb-secondary/60 focus:border-kb-accent focus:outline-none ${
                fieldErrors.email ? 'border-red-500/60' : 'border-kb-border'
              }`}
            />
            {fieldErrors.email && (
              <p className="text-xs text-red-400">{fieldErrors.email}</p>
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

          <p className="text-xs text-kb-secondary">
            New accounts are created with the standard <span className="text-kb-text font-medium">Fan</span> role.
          </p>

          <Button type="submit" disabled={submitting} className="w-full py-2.5">
            {submitting ? 'Creating account...' : 'Create Account'}
          </Button>
        </form>

        <p className="text-center text-sm text-kb-secondary">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-kb-accent hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}

export default SignupPage;
