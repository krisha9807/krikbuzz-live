import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export function PasswordInput({
  id,
  name,
  label,
  value,
  onChange,
  error,
  placeholder = 'Enter password',
  autoComplete = 'current-password',
  disabled = false,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold uppercase tracking-wider text-kb-secondary">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`w-full rounded-xl border bg-kb-bg px-3.5 py-2.5 pr-11 text-sm text-kb-text placeholder:text-kb-secondary/50 transition-colors focus:border-kb-primary focus:outline-none ${
            error ? 'border-kb-danger/70' : 'border-kb-border hover:border-kb-border/90'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-kb-secondary hover:text-kb-primary hover:bg-kb-surface transition-colors"
        >
          {visible ? (
            <EyeOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Eye className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-xs text-kb-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export default PasswordInput;
