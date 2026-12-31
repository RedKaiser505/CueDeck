interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[440px] border border-[#2F3748] rounded-lg bg-[#11141B] shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#F1F5F9]">{title}</h3>
          <p className="text-[13px] text-[#94A0B4] mt-1.5 leading-relaxed">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-md border border-[#232936] text-[12px] font-medium text-[#94A0B4] hover:text-[#F1F5F9] cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded-md text-[12px] font-semibold text-white cursor-pointer ${
              destructive ? 'bg-[#E5484D] hover:bg-[#F2555A]' : 'bg-[#34D399] hover:bg-[#10B981] text-[#0B0D11]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
