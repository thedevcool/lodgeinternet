"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { BrandGlyph } from "@/components/ui/BrandMark";
import { cx } from "@/components/ui/cx";
import { useChromeState } from "@/components/client/PageChrome";

/**
 * The console's top bar: the brand (or a back chevron on a page under More),
 * and the page's title once its large title has scrolled away, as the
 * customer pages' NavBar does. Nothing else: the tab bar carries navigation,
 * and sign-out lives in More.
 */
export default function OpsNavBar() {
  const { chrome, largeTitleHidden } = useChromeState();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cx(
        "sticky top-0 z-30 pt-[env(safe-area-inset-top)] transition-[background-color,box-shadow] duration-300",
        scrolled ? "ui-glass-bar" : "bg-transparent",
      )}
    >
      <div className="relative mx-auto flex h-14 max-w-3xl items-center px-4 sm:px-6">
        {chrome.back ? (
          <Link
            href={chrome.back.href}
            className="-ml-2 inline-flex h-11 min-w-[44px] max-w-[45vw] items-center gap-0.5 rounded-full pr-2 text-[17px] text-accent-ink"
          >
            <ChevronLeft className="h-7 w-7 shrink-0" strokeWidth={2.2} />
            <span className="truncate">{chrome.back.label ?? "Back"}</span>
          </Link>
        ) : (
          <Link
            href="/operations"
            aria-label="Lodge Operations home"
            className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <BrandGlyph className="h-8 w-8" />
            <span
              className={cx(
                "text-[17px] font-semibold tracking-[-0.02em] text-ink transition-opacity",
                chrome.title && largeTitleHidden && "opacity-0",
              )}
            >
              Operations
            </span>
          </Link>
        )}

        {chrome.title && (
          <div
            aria-hidden={!largeTitleHidden}
            className={cx(
              "pointer-events-none absolute left-1/2 max-w-[46%] -translate-x-1/2 truncate text-[17px] font-semibold tracking-[-0.01em] text-ink transition-opacity duration-200",
              largeTitleHidden ? "opacity-100" : "opacity-0",
            )}
          >
            {chrome.title}
          </div>
        )}
      </div>
    </header>
  );
}
