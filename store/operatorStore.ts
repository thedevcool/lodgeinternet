"use client";

/**
 * The operators' console's sign-in state: who is signed in, which hostel the
 * console is showing, and the hand-off of a code from search to Codes.
 *
 * The session itself is the backend's HttpOnly `lodge_ops` cookie, which no
 * script can read (backend/app/core/cookies.py). So the store never decides
 * whether someone is signed in on its own: `check()` asks the backend
 * (`GET /api/operations/me`), and any 401 from a console request ends the
 * session here too (lib/operations/api.ts announces it, OpsChrome listens).
 *
 * Kept apart from the admin store (store/authStore.ts) on purpose: an
 * operator is not an admin, and the two sessions never mix.
 */

import { create } from "zustand";
import { OpsError, opsJson, opsPost, type Operator, type SessionAnswer } from "@/lib/operations/api";

export type OpsStatus = "checking" | "signed-in" | "signed-out" | "unreachable";

/** Every hostel at once, when the operator looks after more than one. */
export const ALL_HOSTELS = "all";

/** The hostel picked on this phone, so the console opens where it was left. */
const HOSTEL_KEY = "lodge:ops-hostel";

function savedHostel(): string {
  if (typeof window === "undefined") return ALL_HOSTELS;
  try {
    return window.localStorage.getItem(HOSTEL_KEY) || ALL_HOSTELS;
  } catch {
    return ALL_HOSTELS;
  }
}

/** Every switch that is on at any of these hostels, once each, in the order first seen. */
export function actionsOf(hostels: { actions?: string[] }[]): string[] {
  return Array.from(new Set(hostels.flatMap((hostel) => hostel.actions ?? [])));
}

/** The saved pick, if it is still one of this operator's hostels. */
function hostelFor(operator: Operator, wanted: string): string {
  if (operator.hostels.length === 1) return operator.hostels[0].id;
  return operator.hostels.some((hostel) => hostel.id === wanted) ? wanted : ALL_HOSTELS;
}

interface OperatorStore {
  status: OpsStatus;
  operator: Operator | null;
  /** A hostel id, or ALL_HOSTELS. */
  hostelId: string;
  /**
   * The network switches on at any of this operator's hostels (each hostel's
   * own list is on `operator.hostels`). Set at sign-in and refreshed by Home.
   */
  actions: string[];
  /** A code typed into search, waiting for the Codes page to look it up. Never put in the URL. */
  pendingCode: string | null;
  /** A device tapped on Home's overview, waiting for the Devices page to open its sheet. */
  pendingDevice: string | null;

  /** Ask the backend who is signed in. */
  check: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  /** Accept an invitation or a new sign-in link, and sign in. */
  accept: (token: string, username: string, password: string, confirmPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  /** The backend said the session is over: forget it here. */
  ended: () => void;
  /** Keep a live session going. False when it is already over. */
  refresh: () => Promise<boolean>;
  markGuideSeen: () => Promise<void>;
  setHostel: (hostelId: string) => void;
  /** Home's dashboard brought each hostel's switches: keep them, in case one changed. */
  takeActions: (hostels: { id: string; actions: string[] }[]) => void;
  setPendingCode: (code: string | null) => void;
  setPendingDevice: (mac: string | null) => void;
}

export const useOperatorStore = create<OperatorStore>((set, get) => {
  const signedIn = (operator: Operator) =>
    set({ status: "signed-in", operator, hostelId: hostelFor(operator, savedHostel()), actions: actionsOf(operator.hostels) });

  return {
    status: "checking",
    operator: null,
    hostelId: ALL_HOSTELS,
    actions: [],
    pendingCode: null,
    pendingDevice: null,

    check: async () => {
      try {
        const answer = await opsJson<{ operator: Operator }>("/api/operations/me", { announce: false });
        signedIn(answer.operator);
      } catch (error) {
        if (error instanceof OpsError && error.code === "UNREACHABLE") {
          set({ status: "unreachable" });
          return;
        }
        set({ status: "signed-out", operator: null });
      }
    },

    login: async (username, password) => {
      const answer = await opsPost<SessionAnswer>("/api/operations/login", { username, password }, { announce: false });
      signedIn(answer.operator);
    },

    accept: async (token, username, password, confirmPassword) => {
      const answer = await opsPost<SessionAnswer>(
        "/api/operations/invite/accept",
        { token, username, password, confirmPassword },
        { announce: false },
      );
      signedIn(answer.operator);
    },

    logout: async () => {
      try {
        await opsPost("/api/operations/logout", {}, { announce: false });
      } finally {
        // Signed out here whatever the network did: the next request would be refused anyway.
        get().ended();
      }
    },

    ended: () => set({ status: "signed-out", operator: null, actions: [], pendingCode: null, pendingDevice: null }),

    refresh: async () => {
      try {
        await opsPost("/api/operations/refresh");
        return true;
      } catch (error) {
        // Offline is not signed out: the next try may well work.
        return error instanceof OpsError && error.code === "UNREACHABLE";
      }
    },

    markGuideSeen: async () => {
      const operator = get().operator;
      if (operator) set({ operator: { ...operator, guideSeen: true } });
      try {
        await opsPost("/api/operations/guide/seen");
      } catch {
        // Only means the tour may show once more on another phone.
      }
    },

    setHostel: (hostelId) => {
      set({ hostelId });
      try {
        window.localStorage.setItem(HOSTEL_KEY, hostelId);
      } catch {
        // storage blocked: the pick lasts until the page is closed
      }
    },

    takeActions: (cards) => {
      const operator = get().operator;
      if (!operator) return;
      const byId = new Map(cards.map((card) => [card.id, card.actions]));
      const hostels = operator.hostels.map((hostel) => ({ ...hostel, actions: byId.get(hostel.id) ?? hostel.actions }));
      set({ operator: { ...operator, hostels }, actions: actionsOf(hostels) });
    },
    setPendingCode: (code) => set({ pendingCode: code }),
    setPendingDevice: (mac) => set({ pendingDevice: mac }),
  };
});
