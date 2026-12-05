"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import AuthShell from "@/components/client/AuthShell";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import TextField from "@/components/ui/TextField";
import { BrandGlyph } from "@/components/ui/BrandMark";
import { OpsError } from "@/lib/operations/api";
import { useOperatorStore } from "@/store/operatorStore";

/**
 * /operations/login: an operator signs in with the username and password
 * they chose when they accepted their invitation
 * (POST /api/operations/login). There is no "forgot password" flow of its
 * own: the owner sends a new sign-in link from Admin › Operators, which lets
 * them choose a new password and keeps their username.
 */
export default function OperationsLoginPage() {
  const router = useRouter();
  const login = useOperatorStore((s) => s.login);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username.trim(), password);
      router.replace("/operations");
    } catch (err) {
      setError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  };

  return (
    <AuthShell
      icon={<BrandGlyph className="h-14 w-14" />}
      title="Lodge Operations"
      // A non-breaking hyphen (U+2011): at 360 px the line broke as "Wi- / Fi".
      subtitle={"For the people looking after our hostels' Wi\u2011Fi."}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField
          label="Username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
        />
        <TextField
          label="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        {error && <InlineAlert>{error}</InlineAlert>}
        <Button type="submit" full loading={busy} disabled={!username.trim() || !password}>
          Sign in
        </Button>
      </form>
      <p className="ui-subhead mt-6 text-ink-2">
        Forgot your password? Ask the person who added you to send a new sign-in link.
      </p>
    </AuthShell>
  );
}
