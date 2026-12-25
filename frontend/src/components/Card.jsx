export function Card({ children, className = '' }) {
  return (
    <div
      className={`rounded-2xl bg-kb-card border border-kb-border shadow-card p-6 ${className}`}
    >
      {children}
    </div>
  );
}

export default Card;
