"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { useHostelDirectory } from "@/lib/useHostelDirectory";
import { profileChanged } from "@/components/client/CustomerProvider";
import Button from "@/components/ui/Button";
import { GroupedList, ListRow } from "@/components/ui/GroupedList";
import Monogram from "@/components/ui/Monogram";
import Sheet from "@/components/ui/Sheet";

/**
 * "Change hostel" on the Account page: the one move a customer may make on
 * their own, before their first purchase, for the person who signed up under
 * the wrong hostel (the owner's rule of 2026-11-29; the app had it first).
 *
 * The backend decides whether the move is still open and says so on the
 * profile (`hostelChangeAvailable`); the Account page shows this only then.
 * The backend also has the last word when asked (PATCH /api/auth/profile):
 * its refusal is shown as it wrote it. After their change, or a purchase,
 * only Lodge support can move the account.
 */
export default function ChangeHostel({
  userId,
  currentHostel,
  onChanged,
}: {
  userId: string;
  currentHostel: string;
  /** The account now belongs to another hostel: reload what the page shows. */
  onChanged: () => void;
}) {
  const dir = useHostelDirectory();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const others = (dir.data?.hostels ?? []).filter((h) => h.name !== currentHostel);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPicked("");
    setError("");
  };

  const move = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await apiFetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, hostelId: picked }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "We couldn't change your hostel. Please try again.");
        return;
      }
      setOpen(false);
      setPicked("");
      // The rest of the site (the hostel lock, the plans pages) follows the profile.
      profileChanged();
      onChanged();
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ListRow onClick={() => setOpen(true)} title="Change hostel" subtitle="Signed up under the wrong one? You can change it once." />

      <Sheet
        open={open}
        onClose={close}
        dismissible={!busy}
        title="Change your hostel"
        showClose
        footer={
          <Button className="w-full" onClick={move} disabled={!picked || busy}>
            {busy ? "Changing…" : picked ? `Move to ${picked}` : "Choose a hostel"}
          </Button>
        }
      >
        <p className="ui-subhead text-ink-2">
          You&apos;re at {currentHostel}. You can change your hostel once, and only before you buy your first plan. Your
          wallet comes with you.
        </p>
        {error && (
          <p role="alert" className="ui-subhead mt-3 rounded-[14px] bg-danger/10 px-3 py-2 text-danger-ink">
            {error}
          </p>
        )}
        <GroupedList className="mt-4">
          {others.map((hostel) => (
            <ListRow
              key={hostel.id}
              onClick={() => setPicked(hostel.name)}
              leading={<Monogram name={hostel.name} />}
              title={hostel.name}
              chevron={false}
              trailing={picked === hostel.name ? <Check className="h-5 w-5 text-accent-ink" aria-label="Chosen" /> : undefined}
            />
          ))}
        </GroupedList>
      </Sheet>
    </>
  );
}
