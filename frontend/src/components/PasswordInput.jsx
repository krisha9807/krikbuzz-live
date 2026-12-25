import { useState } from 'react';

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
      <label htmlFor={id} className="block text-sm font-medium text-kb-text">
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
          className={`w-full rounded-lg border bg-kb-bg px-3.5 py-2.5 pr-12 text-sm text-kb-text placeholder:text-kb-secondary/60 transition-colors focus:border-kb-accent focus:outline-none ${
            error ? 'border-red-500/60' : 'border-kb-border'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium text-kb-secondary hover:text-kb-accent focus-visible:outline-2"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

export default PasswordInput;
