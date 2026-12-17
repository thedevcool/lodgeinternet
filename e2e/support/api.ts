/**
 * The tests' handle on the stand-in API (e2e/mock-api.mjs).
 *
 * Each test gets its own world on the stand-in, named by a random session id
 * that the browser carries as the `e2e_session` cookie. This class starts
 * that world with the scenario the test wants, signs customers and admins in
 * by cookie (the same cookies the stand-in's login routes set), and reads
 * back what the website did (codes held, released, claimed) for assertions.
 *
 * The scenario knobs are documented once, at DEFAULT_SCENARIO in
 * e2e/mock-api.mjs; the `Scenario` type below mirrors them.
 */
import type { APIRequestContext, BrowserContext } from "@playwright/test";
import { ADMIN_COOKIE_KEY, ADMIN_EXPIRES_KEY, ADMIN_PROFILE_KEY } from "../../lib/adminSession";
import admins from "../fixtures/admins.json";
import customers from "../fixtures/customers.json";
import operations from "../fixtures/operations.json";

export const API = "http://localhost:4010";

export type CustomerKey = keyof typeof customers.customers;
export type AdminKey = "ifeoma" | "segun" | "bisi";
/** Operators in e2e/fixtures/operations.json, by username. */
export type OperatorKey = "tunde" | "aisha";

/** One route to break: an error status, or the connection cut. `times` left out = every time. */
export type BrokenRoute = { route: string; status?: number; drop?: boolean; times?: number };

export type Scenario = {
  directory?: "default" | "empty" | "with-school";
  plans?: "default" | "empty";
  /** Codes left, by plan key (e2e/fixtures/plans.json). */
  stock?: Record<string, number>;
  reserve?: "ok" | "sold-out";
  wallet?: "off" | "funded" | "short" | "new" | "dva-failed";
  claim?: "ok" | "error" | "unfulfilled";
  blog?: "default" | "empty";
  covers?: "none" | "approved" | "new";
  tv?: "none" | "returning";
  /** Welcome codes at Palm Court (poster link: WELCOME_POSTER in support/data.ts). */
  giveaway?: "none" | "open" | "ended" | "out-of-codes" | "everyone";
  /** Operations: "up" | "one-down" (Unity, 12 minutes ago) | "unchecked". */
  controllers?: "up" | "one-down" | "unchecked";
  /** Operations' network actions: "off" (every switch off) | "on" (all four on for Unity) |
   * "big" (as "on", with Unity grown to 51 devices, 6 of them off). */
  network?: "off" | "on" | "big";
  /** Admin › Payment processor: "default" (a change and a flag) | "fresh" (as the migration leaves it). */
  payments?: "default" | "fresh";
  maintenance?: boolean;
  fail?: BrokenRoute[];
  /** Routes ("GET /api/hostels") whose answer waits for `release()`. */
  hold?: string[];
};

export type Reservation = { reservationId: string; planId: string; hostel: string; uid: string; released: boolean; claimed: boolean };

export type StandInState = {
  scenario: Required<Scenario>;
  reservations: Reservation[];
  claims: { paymentRef: string; planId: string; reservationId: string | null; code: string }[];
  orders: { pendingId: string; planId: string; reservationId: string | null; amountKobo: number; paid: boolean; polls: number }[];
  walletBalanceKobo: number;
  heldRoutes: string[];
  log: { method: string; path: string; query: string; body: Record<string, unknown>; client: string | null }[];
};

export class StandIn {
  constructor(
    private readonly request: APIRequestContext,
    private readonly context: BrowserContext,
    /** This test's world on the stand-in. */
    readonly session: string,
  ) {}

  private async post(path: string, data: object): Promise<void> {
    const response = await this.request.post(`${API}${path}`, { data: { session: this.session, ...data } });
    if (!response.ok()) throw new Error(`Stand-in API refused ${path}: ${response.status()} ${await response.text()}`);
  }

  /** Start this test's world afresh with these knobs (everything else default). */
  async scenario(knobs: Scenario = {}): Promise<void> {
    await this.post("/__scenario", knobs);
  }

  /** Let held answers go (all of them, or one route's). */
  async release(route?: string): Promise<void> {
    await this.post("/__release", route ? { route } : {});
  }

  /** The customer's bank transfer has arrived: the next status poll says paid. */
  async transferLanded(): Promise<void> {
    await this.post("/__transfer-landed", {});
  }

  /** What the website did in this world so far. */
  async state(): Promise<StandInState> {
    const response = await this.request.get(`${API}/__state?session=${encodeURIComponent(this.session)}`);
    return (await response.json()) as StandInState;
  }

  /** Sign a fixture customer in, as the stand-in's login route would. */
  async signIn(who: CustomerKey): Promise<(typeof customers.customers)[CustomerKey]> {
    const customer = customers.customers[who];
    await this.context.addCookies([
      { name: "lodge_customer", value: customer.uid, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
    ]);
    return customer;
  }

  /** Sign an admin in for the blog review desk. */
  async signInAdmin(who: AdminKey): Promise<void> {
    await this.context.addCookies([
      { name: "lodge_admin", value: who, domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
    ]);
  }

  /**
   * Sign an admin into the admin console (/admin/...). Beyond the cookie, the
   * console keeps who is signed in and until when in the browser's storage
   * (store/authStore.ts), as its own sign-in page would leave them.
   */
  async signInAdminConsole(who: AdminKey): Promise<void> {
    await this.signInAdmin(who);
    const admin = admins.admins[who];
    const profile = {
      username: admin.username,
      role: admin.isSuperAdmin ? "super-admin" : "admin",
      modulePermissions: admin.modulePermissions,
      hostels: admin.hostels,
      isSuperAdmin: admin.isSuperAdmin,
      isPartner: "isPartner" in admin ? admin.isPartner : false,
      partnerSplitPercent: "partnerSplitPercent" in admin ? admin.partnerSplitPercent : 0,
    };
    await this.context.addInitScript(
      ([keys, saved]) => {
        // Init scripts run in every frame. The accessibility scan's sandboxed frame
        // has no origin, and reading localStorage there throws a page error.
        if (window.location.origin === "null") return;
        window.localStorage.setItem(keys.flag, "true");
        window.localStorage.setItem(keys.profile, JSON.stringify(saved));
        window.localStorage.setItem(keys.expires, String(Date.now() + 12 * 3600 * 1000));
      },
      [{ flag: ADMIN_COOKIE_KEY, profile: ADMIN_PROFILE_KEY, expires: ADMIN_EXPIRES_KEY }, profile] as const,
    );
  }

  /** Sign an operator into the console, as the stand-in's sign-in route would. */
  async signInOperator(who: OperatorKey): Promise<void> {
    const operator = operations.operators.find((op) => op.username === who);
    if (!operator) throw new Error(`No fixture operator called ${who}`);
    await this.context.addCookies([
      { name: "lodge_ops", value: String(operator.id), domain: "localhost", path: "/", httpOnly: true, sameSite: "Lax" },
    ]);
  }
}
