"use client";

import { useEffect, useState, type ReactNode } from "react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import { OpsError } from "@/lib/operations/api";

/**
 * The one confirm step every action that cuts people off goes through:
 * restart, reconnect, block, turning a Wi-Fi network off (the approved
 * design's "Restart Block B access point?" sheet).
 *
 * It says what will happen in plain words, and the button names the action
 * ("Restart Block B"), never just "OK". If the backend refuses, its sentence
 * is shown here and the sheet stays open, so the operator sees why and can
 * back out. A 401 is left to the console's chrome, which signs them out.
 */
export default function ConfirmSheet({
  open,
  title,
  children,
  confirmLabel,
  destructive = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** Red, for blocking and turning a network off. */
  destructive?: boolean;
  /** Does the action. Throw to keep the sheet open with the error shown. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A fresh question each time it opens.
  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      if (!(err instanceof OpsError && err.status === 401)) {
        setError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={busy ? undefined : onClose} title={title} layer="sheet-over">
      <div className="space-y-3 text-[16px] leading-[23px] text-ink-2">{children}</div>
      {error && <InlineAlert className="mt-4">{error}</InlineAlert>}
      <div className="mt-6 space-y-2.5">
        <Button full variant={destructive ? "destructive" : "filled"} loading={busy} onClick={() => void confirm()}>
          {confirmLabel}
        </Button>
        <Button full variant="gray" disabled={busy} onClick={onClose}>
          Not now
        </Button>
      </div>
    </Sheet>
  );
}
