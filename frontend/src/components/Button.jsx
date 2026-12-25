export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) {
  const variants = {
    primary:
      'bg-kb-primary text-kb-on-primary hover:bg-kb-primary-hover border border-transparent font-semibold shadow-soft',
    secondary:
      'bg-kb-surface text-kb-text border border-kb-border hover:border-kb-primary/60 hover:bg-kb-surface/80',
    outline:
      'bg-transparent text-kb-text border border-kb-border hover:border-kb-primary hover:text-kb-primary',
    gold:
      'bg-kb-gold/15 text-kb-gold border border-kb-gold/40 hover:bg-kb-gold/25',
    danger:
      'bg-kb-danger/15 text-kb-danger border border-kb-danger/40 hover:bg-kb-danger/25',
    ghost:
      'bg-transparent text-kb-secondary hover:text-kb-text hover:bg-kb-surface/60 border border-transparent',
  };

  const sizes = {
    sm: 'px-3 py-1.5 text-xs rounded-lg',
    md: 'px-4 py-2 text-sm rounded-xl',
    lg: 'px-5 py-2.5 text-sm rounded-xl',
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 ${variants[variant] || variants.primary} ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export default Button;
