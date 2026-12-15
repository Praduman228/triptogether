import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Modal } from "./expense-modals";
import { money, type Expense, type Settlement } from "@/lib/finance";
import { deleteExpense, deleteSettlement } from "@/lib/trips.functions";

type Props = {
  expense: Expense;
  expenses: Expense[];
  settlements: Settlement[];
  currency: string;
  userId: string;
  getName: (id: string) => string;
  onDone: () => Promise<void> | void;
  onClose: () => void;
};

/** Payments between two people who were both part of the expense (as payer or beneficiary). */
function relatedSettlements(expense: Expense, settlements: Settlement[]) {
  const people = new Set(
    [...expense.expense_contributions, ...expense.expense_splits].map((s) => s.user_id),
  );
  return settlements
    .filter(
      (s) => s.trip_id === expense.trip_id && people.has(s.sender_id) && people.has(s.recipient_id),
    )
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
}

export function DeleteExpenseModal({
  expense,
  expenses,
  settlements,
  currency,
  userId,
  getName,
  onDone,
  onClose,
}: Props) {
  const removeExpense = useServerFn(deleteExpense);
  const removeSettlement = useServerFn(deleteSettlement);
  const related = useMemo(() => relatedSettlements(expense, settlements), [expense, settlements]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const reversed = expenses.some((e) => e.reversal_of === expense.id);

  const warning = expense.reversal_of
    ? "Delete this reversal? The original expense will count again."
    : reversed
      ? "Delete this expense and its reversal? This cannot be undone."
      : "Delete this expense? Balances will be recalculated. This cannot be undone.";

  const toggle = (id: string, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const confirm = async () => {
    setBusy(true);
    try {
      await removeExpense({ data: expense.id });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
      setBusy(false);
      return;
    }
    let failed = 0;
    for (const id of chosen) {
      try {
        await removeSettlement({ data: id });
      } catch {
        failed++;
      }
    }
    await onDone();
    setBusy(false);
    if (failed)
      toast.error(
        `Expense deleted, but ${failed} payment${failed > 1 ? "s" : ""} could not be deleted.`,
      );
    else if (chosen.size)
      toast.success(`Expense and ${chosen.size} payment${chosen.size > 1 ? "s" : ""} deleted.`);
    else toast.success("Expense deleted.");
    onClose();
  };

  return (
    <Modal title={`Delete “${expense.title}”`} onClose={busy ? () => {} : onClose}>
      <p className="text-sm mb-4">{warning}</p>
      {related.length > 0 && (
        <>
          <h3 className="text-sm font-bold">Also delete payments?</h3>
          <p className="text-xs text-muted-foreground mb-3">
            These payments are between people in this expense. A payment can cover several expenses,
            so only tick the ones made for this expense.
          </p>
          <div className="mb-4">
            {related.map((s) => {
              const mine = s.created_by === userId;
              const id = `del-settle-${s.id}`;
              return (
                <label
                  key={s.id}
                  htmlFor={id}
                  className={`ledger-row ${mine ? "cursor-pointer" : "opacity-60"}`}
                >
                  <Checkbox
                    id={id}
                    disabled={!mine || busy}
                    checked={chosen.has(s.id)}
                    onCheckedChange={(v) => toggle(s.id, v === true)}
                  />
                  <div className="flex-1">
                    <p className="ledger-title">
                      {getName(s.sender_id)} paid {getName(s.recipient_id)}
                    </p>
                    <p className="ledger-caption">
                      {new Date(s.occurred_at).toLocaleDateString()} ·{" "}
                      {s.note || "Payment recorded"}
                      {!mine &&
                        ` · recorded by ${s.created_by ? getName(s.created_by) : "someone else"}`}
                    </p>
                  </div>
                  <strong className="text-sm">{money(s.amount, currency)}</strong>
                </label>
              );
            })}
          </div>
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="destructive" disabled={busy} onClick={confirm}>
          <Trash2 />
          {busy
            ? "Deleting…"
            : chosen.size
              ? `Delete expense + ${chosen.size} payment${chosen.size > 1 ? "s" : ""}`
              : "Delete expense"}
        </Button>
      </div>
    </Modal>
  );
}
