import { Award, CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { usePantry } from '../context/PantryContext';

export function ToastStack() {
  const { toasts, dismissToast } = usePantry();
  if (!toasts.length) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === 'achievement'
            ? Award
            : t.tone === 'success'
              ? CheckCircle2
              : t.tone === 'error'
                ? AlertCircle
                : Info;
        const style =
          t.tone === 'achievement'
            ? 'bg-[#fbf3d5] border-[#e7cc74] text-[#1d1a39]'
            : t.tone === 'error'
              ? 'bg-[#fbe9e7] border-[#eabcb7] text-[#7a231a]'
              : 'bg-[#fcfbf6] border-[#d7e1ce] text-[#1d1a39]';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg transition-all duration-200 ${style}`}
          >
            <Icon className="h-5 w-5 shrink-0 mt-0.5 text-[#2e5e3e]" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug">{t.title}</p>
              {t.description && (
                <p className="text-xs text-[#56526d] mt-0.5 leading-snug">{t.description}</p>
              )}
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="p-1 text-[#78748f] hover:text-[#1d1a39] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
