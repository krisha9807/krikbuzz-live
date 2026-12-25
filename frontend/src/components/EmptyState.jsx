import { Inbox } from 'lucide-react';

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="rounded-2xl border border-dashed border-kb-border bg-kb-surface/30 px-6 py-10 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-kb-surface text-kb-secondary border border-kb-border">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-kb-text">{title}</h3>
      {description && (
        <p className="mx-auto mt-1.5 max-w-md text-xs text-kb-secondary leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export default EmptyState;
