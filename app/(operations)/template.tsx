import type { ReactNode } from "react";

/**
 * Re-mounts on every navigation, so each new screen rises in, as on the
 * customer pages. The bars live in the layout, so they stay still.
 */
export default function OperationsTemplate({ children }: { children: ReactNode }) {
  return <div className="ui-page-in">{children}</div>;
}
