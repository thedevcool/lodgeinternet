"use client";

/**
 * Loads one console route for the hostel a page is showing (Devices, People,
 * the Wi-Fi networks), and keeps the three states every data view needs
 * (standard F4): loading, the answer, or the backend's own error sentence
 * with a way to try again.
 *
 * `path` null means there is nothing to load (no hostel has the switch on),
 * and the page shows that instead. A new path (another hostel picked) drops
 * the old answer straight away, so one hostel's devices are never shown
 * under another's name.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { OpsError, opsJson } from "./api";

export type HostelData<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => Promise<void>;
};

export function useHostelData<T>(path: string | null): HostelData<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  // The path the latest request was for: an answer that arrives after the
  // operator has switched hostels is dropped.
  const latest = useRef(path);

  const reload = useCallback(async () => {
    latest.current = path;
    if (!path) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const answer = await opsJson<T>(path);
      if (latest.current !== path) return;
      setData(answer);
      setError(null);
    } catch (err) {
      if (latest.current !== path) return;
      // A 401 is handled by the chrome, which goes back to the sign-in page.
      if (err instanceof OpsError && err.status === 401) return;
      setError(err instanceof OpsError ? err.message : "Something went wrong. Try again.");
    } finally {
      if (latest.current === path) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setData(null);
    setError(null);
    void reload();
  }, [reload]);

  return { data, error, loading, reload };
}
