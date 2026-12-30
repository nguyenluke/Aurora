export interface ToastMessage {
  id: string;
  text: string;
  kind?: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

export function Toast({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="toast-item"
          style={{
            borderLeftColor:
              t.kind === 'error' ? '#d64e4e' : t.kind === 'info' ? '#9b978d' : '#e65f2b',
            pointerEvents: t.onAction ? 'auto' : 'none',
          }}
        >
          <span>{t.text}</span>
          {t.actionLabel && t.onAction && (
            <button
              className="toast-action-btn"
              onClick={t.onAction}
              type="button"
            >
              {t.actionLabel}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
