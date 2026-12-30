import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  kind?: 'success' | 'error' | 'info';
}

export function Toast({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-container" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast-item">
          {t.kind === 'error' ? (
            <AlertCircle size={14} color="#fb7185" />
          ) : t.kind === 'info' ? (
            <Info size={14} color="#38bdf8" />
          ) : (
            <CheckCircle2 size={14} color="#34d399" />
          )}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
