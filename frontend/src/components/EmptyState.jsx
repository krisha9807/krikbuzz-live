export function EmptyState({ title, description, action }) {
  return (
    <div className="rounded-xl border border-dashed border-kb-border bg-kb-bg/40 p-8 text-center">
      <h3 className="text-base font-semibold text-kb-text">{title}</h3>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm text-kb-secondary">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export default EmptyState;
