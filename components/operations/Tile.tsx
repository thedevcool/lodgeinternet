import type { ReactNode } from "react";
import { cx } from "@/components/ui/cx";

/**
 * The coloured icon square at the start of a console list row, sized like
 * the customer pages' Monogram (48 px) so the row dividers line up.
 * `className` gives its colour, as a whole class ("bg-accent").
 */
export default function Tile({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cx(
        "flex h-12 w-12 shrink-0 items-center justify-center rounded-[13px] text-white [&_svg]:h-[22px] [&_svg]:w-[22px]",
        className,
      )}
    >
      {children}
    </span>
  );
}
