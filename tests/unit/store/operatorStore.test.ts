/**
 * Guards store/operatorStore.ts: the operators' console's sign-in state.
 *
 * The session is the backend's HttpOnly cookie; the store only learns from
 * the backend whether someone is signed in. What has to hold: every request
 * says it comes from the console (X-Lodge-Client: operations) and carries
 * the cookie; a 401 means signed out, but no connection does not; signing
 * out forgets everything even when the network fails; the hostel picked is
 * remembered only while it is still one of the operator's.
 *
 * The store is a module-level singleton, so each test loads a fresh copy.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBackend, json, type FakeBackend } from "../../helpers/backend";

const TUNDE = {
  id: 1,
  username: "tunde",
  name: "Tunde Bakare",
  email: "tunde.bakare@example.com",
  guideSeen: false,
  hostels: [
    { id: "hst_unity", name: "Unity Lodge", controllerId: "ctl_unity", actions: [] as string[] },
    { id: "hst_harmony", name: "Harmony House", controllerId: "ctl_unity", actions: [] as string[] },
  ],
};
const SESSION = { success: true, expiresAt: 1_900_000_000, operator: TUNDE };

let backend: FakeBackend;

beforeEach(() => {
  backend = fakeBackend();
  vi.resetModules();
  window.localStorage.clear();
});

async function loadStore() {
  const { useOperatorStore, ALL_HOSTELS } = await import("@/store/operatorStore");
  return { store: useOperatorStore, ALL_HOSTELS };
}

describe("finding out who is signed in", () => {
  it("asks the backend, as the console, with the cookie", async () => {
    backend.on("GET /api/operations/me", () => json({ success: true, operator: TUNDE }));
    const { store } = await loadStore();

    await store.getState().check();

    expect(store.getState().status).toBe("signed-in");
    expect(store.getState().operator?.username).toBe("tunde");
    const [request] = backend.sent("GET /api/operations/me");
    expect(request.headers.get("X-Lodge-Client")).toBe("operations");
    expect(request.credentials).toBe("include");
  });

  it("treats a 401 as signed out, without announcing it (nobody was signed in)", async () => {
    backend.on("GET /api/operations/me", () => json({ error: "Please sign in to continue.", code: "operator_auth_required" }, 401));
    const announced = vi.fn();
    window.addEventListener("lodge:operator-signed-out", announced);
    const { store } = await loadStore();

    await store.getState().check();

    expect(store.getState().status).toBe("signed-out");
    expect(announced).not.toHaveBeenCalled();
    window.removeEventListener("lodge:operator-signed-out", announced);
  });

  it("tells 'can't reach Lodge' apart from signed out", async () => {
    backend.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { store } = await loadStore();

    await store.getState().check();

    expect(store.getState().status).toBe("unreachable");
  });
});

describe("signing in and accepting", () => {
  it("signs in with the username and password, and keeps the backend's refusal as the message", async () => {
    backend.on("POST /api/operations/login", (request) =>
      request.body.password === "right-one"
        ? json(SESSION)
        : json({ error: "That username and password don't match.", code: "INVALID_CREDENTIALS" }, 401),
    );
    const { store } = await loadStore();

    await expect(store.getState().login("tunde", "wrong")).rejects.toMatchObject({
      message: "That username and password don't match.",
      code: "INVALID_CREDENTIALS",
    });
    expect(store.getState().status).toBe("checking");

    await store.getState().login("tunde", "right-one");
    expect(store.getState().status).toBe("signed-in");
  });

  it("accepts an invitation with the password typed twice", async () => {
    backend.on("POST /api/operations/invite/accept", () => json(SESSION));
    const { store } = await loadStore();

    await store.getState().accept("tok-1", "tunde", "a-good-password", "a-good-password");

    expect(backend.sent("POST /api/operations/invite/accept")[0].body).toEqual({
      token: "tok-1",
      username: "tunde",
      password: "a-good-password",
      confirmPassword: "a-good-password",
    });
    expect(store.getState().operator?.id).toBe(1);
  });
});

describe("the hostel picked", () => {
  it("is remembered on this phone while it is still one of the operator's", async () => {
    window.localStorage.setItem("lodge:ops-hostel", "hst_harmony");
    backend.on("GET /api/operations/me", () => json({ success: true, operator: TUNDE }));
    const { store } = await loadStore();

    await store.getState().check();
    expect(store.getState().hostelId).toBe("hst_harmony");
  });

  it("falls back to all hostels when the saved one was taken away", async () => {
    window.localStorage.setItem("lodge:ops-hostel", "hst_gone");
    backend.on("GET /api/operations/me", () => json({ success: true, operator: TUNDE }));
    const { store, ALL_HOSTELS } = await loadStore();

    await store.getState().check();
    expect(store.getState().hostelId).toBe(ALL_HOSTELS);
  });

  it("is the only hostel for an operator who has one", async () => {
    backend.on("GET /api/operations/me", () => json({ success: true, operator: { ...TUNDE, hostels: [TUNDE.hostels[0]] } }));
    const { store } = await loadStore();

    await store.getState().check();
    expect(store.getState().hostelId).toBe("hst_unity");
  });
});

describe("the network switches", () => {
  it("come with the hostels at sign-in, and Home's dashboard keeps them current", async () => {
    const withDevices = { ...TUNDE, hostels: [{ ...TUNDE.hostels[0], actions: ["devices"] }, TUNDE.hostels[1]] };
    backend.on("GET /api/operations/me", () => json({ success: true, operator: withDevices }));
    const { store } = await loadStore();

    await store.getState().check();
    expect(store.getState().actions).toEqual(["devices"]);

    // The superadmin turned People on, and off Devices, while the console was open.
    store.getState().takeActions([
      { id: "hst_unity", actions: ["clients"] },
      { id: "hst_harmony", actions: ["clients", "wan"] },
    ]);
    expect(store.getState().actions).toEqual(["clients", "wan"]);
    expect(store.getState().operator?.hostels.map((h) => h.actions)).toEqual([["clients"], ["clients", "wan"]]);
  });

  it("are forgotten on signing out", async () => {
    backend.on("GET /api/operations/me", () => json({ success: true, operator: { ...TUNDE, hostels: [{ ...TUNDE.hostels[0], actions: ["ssid"] }] } }));
    const { store } = await loadStore();
    await store.getState().check();
    store.getState().setPendingDevice("50-91-E3-0A-11-A1");
    store.getState().ended();
    expect(store.getState().actions).toEqual([]);
    // A device tapped on Home doesn't wait for the next person to sign in.
    expect(store.getState().pendingDevice).toBeNull();
  });
});

describe("staying signed in, and leaving", () => {
  it("renews a live session; a refused renewal means it's over, no connection doesn't", async () => {
    const { store } = await loadStore();

    backend.on("POST /api/operations/refresh", () => json({ success: true, expiresAt: 1 }));
    expect(await store.getState().refresh()).toBe(true);

    backend.on("POST /api/operations/refresh", () => json({ error: "Session ended" }, 401));
    expect(await store.getState().refresh()).toBe(false);

    backend.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    expect(await store.getState().refresh()).toBe(true);
  });

  it("signs out here even when the network fails", async () => {
    backend.on("POST /api/operations/login", () => json(SESSION));
    const { store } = await loadStore();
    await store.getState().login("tunde", "right-one");
    store.getState().setPendingCode("48151623");

    backend.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await store.getState().logout().catch(() => undefined);

    expect(store.getState()).toMatchObject({ status: "signed-out", operator: null, pendingCode: null });
  });

  it("marks the tour seen at once, and tells the backend", async () => {
    backend.on("POST /api/operations/login", () => json(SESSION));
    backend.on("POST /api/operations/guide/seen", () => json({ success: true }));
    const { store } = await loadStore();
    await store.getState().login("tunde", "right-one");

    await store.getState().markGuideSeen();

    expect(store.getState().operator?.guideSeen).toBe(true);
    expect(backend.sent("POST /api/operations/guide/seen")).toHaveLength(1);
  });
});
