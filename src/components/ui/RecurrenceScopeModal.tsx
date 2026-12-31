import { useEffect } from "react";
import { ModalPortal } from "../ModalPortal";
import { formatDisplayDate } from "../../lib/formatters";

export type RecurrenceScopeAction = "edit" | "delete" | "complete";
export type RecurrenceScopeChoice = "single" | "all";

export function RecurrenceScopeModal({
  action,
  itemLabel,
  occurrenceDate,
  isCompleting = true,
  onSelect,
  onCancel,
}: {
  action: RecurrenceScopeAction;
  itemLabel: "event" | "task";
  occurrenceDate: string;
  isCompleting?: boolean;
  onSelect: (choice: RecurrenceScopeChoice) => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const dateLabel = formatDisplayDate(occurrenceDate, false);
  const title =
    action === "delete"
      ? `Delete recurring ${itemLabel}?`
      : action === "complete"
      ? isCompleting
        ? `Mark recurring ${itemLabel} done?`
        : `Mark recurring ${itemLabel} incomplete?`
      : `Save changes to recurring ${itemLabel}?`;

  const singleLabel =
    action === "delete"
      ? `Delete only this occurrence (${dateLabel})`
      : action === "complete"
      ? `Just this occurrence (${dateLabel})`
      : `Only this occurrence (${dateLabel})`;

  const allLabel =
    action === "delete"
      ? "Delete all occurrences"
      : action === "complete"
      ? "All occurrences"
      : "All occurrences";

  return (
    <ModalPortal onClose={onCancel} zIndexClass="z-[150]">
      <div
        className="w-full max-w-sm rounded-2xl bg-[var(--modal-bg)] border border-[var(--divider)] p-6 space-y-4 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Choose whether this change applies only to {dateLabel} or the entire repeating series.
          </p>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => onSelect("single")}
            className="btn-secondary w-full py-2.5 px-3 text-sm text-left"
          >
            {singleLabel}
          </button>
          <button
            type="button"
            onClick={() => onSelect("all")}
            className={
              action === "delete"
                ? "w-full py-2.5 px-3 rounded-lg text-sm font-semibold bg-[var(--warning)] text-white text-left"
                : "btn-primary w-full py-2.5 px-3 text-sm text-left"
            }
          >
            {allLabel}
          </button>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="btn-minor w-full py-1.5 text-xs"
        >
          Cancel
        </button>
      </div>
    </ModalPortal>
  );
}
