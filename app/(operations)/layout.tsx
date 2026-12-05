import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import OpsChrome from "@/components/operations/OpsChrome";
import { THEME_INIT_SCRIPT } from "@/components/client/ThemeToggle";

/**
 * Layout for the operators' console (/operations). It is a route group of its
 * own, next to the customer pages' "(client)" group: it looks like the
 * customer website (same tokens, Inter, light and dark, the floating tab bar)
 * but carries none of its chrome, sign-in or maintenance redirect. Operators
 * keep working while the site is locked for maintenance; the backend lets
 * their routes through (backend/app/services/lockdown.py).
 *
 * Kept a Server Component so it can export `viewport` and read the request's
 * nonce for the pre-paint theme script (middleware.ts).
 */
export const metadata: Metadata = {
  title: "Lodge Operations",
  description: "For the people looking after Lodge Internet's hostels.",
  // Staff pages: nothing here belongs in a search engine.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  viewportFit: "cover",
};

export default function OperationsLayout({ children }: { children: ReactNode }) {
  const nonce = headers().get("x-nonce") ?? undefined;
  return (
    <div className="client-root flex min-h-dvh flex-col">
      {/* Apply a saved Light/Dark choice before first paint (no flash). */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      <OpsChrome>{children}</OpsChrome>
    </div>
  );
}
