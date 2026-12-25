export function Card({ children, className = '', hover = false, ...props }) {
  return (
    <div
      className={`rounded-2xl bg-kb-card border border-kb-border shadow-card p-5 sm:p-6 ${
        hover
          ? 'transition-all duration-200 hover:border-kb-primary/40 hover:-translate-y-0.5'
          : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export default Card;
