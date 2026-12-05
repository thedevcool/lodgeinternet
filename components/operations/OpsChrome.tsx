"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { PageChromeProvider } from "@/components/client/PageChrome";
import { OPS_SIGNED_OUT_EVENT } from "@/lib/operations/api";
import { useOperatorStore } from "@/store/operatorStore";
import OpsNavBar from "./OpsNavBar";
import OpsTabBar from "./OpsTabBar";
import GuideTour from "./GuideTour";

/**
 * The frame around every console page, and its door.
 *
 * - Asks the backend who is signed in, once, when the console opens. Signed
 *   out, every page but sign-in and accept goes to /operations/login; signed
 *   in, the sign-in page goes to Home.
 * - Hears the API client's "signed out" (any 401) and goes back to sign-in,
 *   so a session that ends (a hostel change, a suspension, the 8 hours
 *   running out) never leaves a page half-empty.
 * - Renews the session every 20 minutes while the console is open, so an
 *   operator mid-shift isn't signed out, and an idle one is.
 * - Draws the top bar, the tab bar, the first-sign-in tour, and the
 *   #client-portal node that sheets render into.
 */

const PUBLIC = [/^\/operations\/login/, /^\/operations\/accept/];
const RENEW_EVERY_MS = 20 * 60 * 1000;

export default function OpsChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/operations";
  const router = useRouter();
  const status = useOperatorStore((s) => s.status);
  const check = useOperatorStore((s) => s.check);
  const ended = useOperatorStore((s) => s.ended);
  const refresh = useOperatorStore((s) => s.refresh);
  const isPublic = PUBLIC.some((rule) => rule.test(pathname));

  useEffect(() => {
    if (useOperatorStore.getState().status === "checking") void check();
  }, [check]);

  useEffect(() => {
    const onSignedOut = () => ended();
    window.addEventListener(OPS_SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(OPS_SIGNED_OUT_EVENT, onSignedOut);
  }, [ended]);

  useEffect(() => {
    if (status === "signed-out" && !isPublic) router.replace("/operations/login");
    if (status === "signed-in" && /^\/operations\/login/.test(pathname)) router.replace("/operations");
  }, [status, isPublic, pathname, router]);

  useEffect(() => {
    if (status !== "signed-in") return;
    const timer = window.setInterval(async () => {
      if (!(await refresh())) ended();
    }, RENEW_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [status, refresh, ended]);

  const showTabBar = status === "signed-in" && !isPublic;

  let body: ReactNode = children;
  if (!isPublic && status === "unreachable") {
    body = <ErrorState title="Can't reach Lodge right now" message="Check your connection and try again." onRetry={() => void check()} />;
  } else if (!isPublic && status !== "signed-in") {
    body = <ConsoleSkeleton />;
  }

  return (
    <PageChromeProvider>
      <OpsNavBar />
      <div
        className={cx(
          "flex flex-1 flex-col pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]",
          // Leave room for the floating tab bar.
          showTabBar && "pb-[calc(env(safe-area-inset-bottom)+96px)]",
        )}
      >
        <main className="flex-1">{body}</main>
      </div>
      {showTabBar && <OpsTabBar />}
      {showTabBar && <GuideTour />}
      <div id="client-portal" />
    </PageChromeProvider>
  );
}

/** What a console page looks like while the sign-in is being checked. */
function ConsoleSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 pt-4" role="status" aria-busy aria-label="Loading">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-[52px] w-full rounded-2xl" />
      <Skeleton className="h-40 w-full rounded-card" />
      <Skeleton className="h-40 w-full rounded-card" />
    </div>
  );
}
