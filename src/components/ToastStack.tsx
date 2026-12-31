import { Undo2, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export function ToastStack() {
  const { toasts, dismissToast, undo, canUndo } = useWorkspace();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[340px] max-w-[calc(100vw-2rem)]">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="px-3.5 py-2.5 rounded-md border border-[#2F3748] bg-[#171B24] shadow-xl flex items-center justify-between gap-3 text-[12px]"
        >
          <span
            className={`truncate ${
              t.tone === 'success'
                ? 'text-[#34D399]'
                : t.tone === 'warning'
                ? 'text-[#F59E0B]'
                : t.tone === 'danger'
                ? 'text-[#F87171]'
                : 'text-[#F1F5F9]'
            }`}
          >
            {t.message}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {t.undoAvailable && canUndo && (
              <button
                onClick={() => {
                  undo();
                  dismissToast(t.id);
                }}
                className="flex items-center gap-1 font-medium text-[#F1F5F9] hover:text-[#E5484D] cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                Undo
              </button>
            )}
            <button
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="text-[#667387] hover:text-[#F1F5F9] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
