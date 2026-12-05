"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import AuthShell, { AuthFallback } from "@/components/client/AuthShell";
import Button, { ButtonLink } from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import TextField from "@/components/ui/TextField";
import { BrandGlyph } from "@/components/ui/BrandMark";
import { listWords } from "@/lib/operations/guide";
import { OpsError, opsPost, type InviteCheck } from "@/lib/operations/api";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/accept?token=…: where the invitation email's link lands.
 *
 * The page first asks what the link is for (POST /api/operations/invite/check):
 * a first invitation asks for a username and the password twice; a new
 * sign-in link (a forgotten password) keeps the username and asks only for
 * the password. Accepting signs the operator in and opens Home.
 *
 * The link works once and lasts 3 days. A used, replaced or expired link gets
 * the backend's own sentence and a way forward, never a blank form.
 */
export default function AcceptPage() {
  return (
    <Suspense fallback={<AuthFallback />}>
      <Accept />
    </Suspense>
  );
}

type LinkState = { kind: "checking" } | { kind: "ok"; invite: InviteCheck } | { kind: "bad"; message: string; code: string };

function Accept() {
  const router = useRouter();
  const token = useSearchParams()?.get("token") ?? "";
  const accept = useOperatorStore((s) => s.accept);
  const [link, setLink] = useState<LinkState>({ kind: "checking" });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);

  useEffect(() => {
    if (!token) {
      setLink({ kind: "bad", message: "This link is missing part of it. Open it again from the email.", code: "LINK_INVALID" });
      return;
    }
    opsPost<InviteCheck>("/api/operations/invite/check", { token }, { announce: false })
      .then((invite) => setLink({ kind: "ok", invite }))
      .catch((err) =>
        setLink({
          kind: "bad",
          message: err instanceof OpsError ? err.message : "Something went wrong. Try again.",
          code: err instanceof OpsError ? err.code : "",
        }),
      );
  }, [token]);

  if (link.kind === "checking") return <AuthFallback />;

  if (link.kind === "bad") {
    return (
      <AuthShell icon={<BrandGlyph className="h-14 w-14" />} title="This link won't work">
        <InlineAlert tone="warning">{link.message}</InlineAlert>
        <ButtonLink href="/operations/login" full className="mt-6">
          Go to sign in
        </ButtonLink>
      </AuthShell>
    );
  }

  const { invite } = link;
  const newLink = Boolean(invite.username);
  // A mismatch is caught here, before the password is sent; the backend checks again.
  const mismatch = confirm.length > 0 && password !== confirm ? "The two passwords don't match." : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (mismatch) return;
    setBusy(true);
    setError(null);
    try {
      await accept(token, newLink ? "" : username.trim().toLowerCase(), password, confirm);
      router.replace("/operations");
    } catch (err) {
      setError({
        message: err instanceof OpsError ? err.message : "Something went wrong. Try again.",
        code: err instanceof OpsError ? err.code : "",
      });
      setBusy(false);
    }
  };

  const greeting = invite.name ? `Welcome, ${invite.name.split(" ")[0]}` : "Welcome";
  return (
    <AuthShell
      icon={<BrandGlyph className="h-14 w-14" />}
      title={newLink ? "Choose a new password" : greeting}
      subtitle={
        newLink
          ? `You'll keep your username, ${invite.username}.`
          : `You've been added to look after ${listWords(invite.hostels)}. Choose a username and a password to get started.`
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {!newLink && (
          <TextField
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            hint="Letters and numbers, starting with a letter. You'll use it to sign in."
            error={error?.code === "USERNAME_TAKEN" || error?.code === "USERNAME_INVALID" ? error.message : null}
            required
          />
        )}
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          hint="At least 8 characters."
          required
        />
        <TextField
          label="Type the password again"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          error={mismatch}
          required
        />
        {error && error.code !== "USERNAME_TAKEN" && error.code !== "USERNAME_INVALID" && <InlineAlert>{error.message}</InlineAlert>}
        <Button
          type="submit"
          full
          loading={busy}
          disabled={Boolean(mismatch) || !password || !confirm || (!newLink && !username.trim())}
        >
          {newLink ? "Save and sign in" : "Create my sign-in"}
        </Button>
      </form>
      <p className="ui-footnote mt-6 text-ink-2">Signing in as {invite.email}.</p>
    </AuthShell>
  );
}
