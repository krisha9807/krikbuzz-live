export function Button({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}) {
  const variants = {
    primary:
      'bg-kb-primary text-kb-text hover:bg-kb-accent border border-transparent',
    secondary:
      'bg-transparent text-kb-text border border-kb-border hover:border-kb-accent hover:text-kb-accent',
    ghost:
      'bg-transparent text-kb-secondary hover:text-kb-text border border-transparent',
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant] || variants.primary} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export default Button;
