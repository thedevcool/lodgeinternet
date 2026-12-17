/**
 * Stand-in for the Lodge Internet backend, for the end-to-end tests.
 *
 * The website is a client of the backend (engineering standard P1): it shows
 * the prices, stock and balances the API returns. This small server answers
 * the routes the website calls, from the files in e2e/fixtures/, so the tests
 * can run the real, built website against known data. It is a real HTTP
 * server and not browser-side interception because the Next server calls the
 * API too (the legal pages and the blog are written on the server).
 *
 * How a test controls it
 * ──────────────────────
 * Every browser the tests open carries a cookie `e2e_session=<id>`. The
 * server keeps one separate world per id (who has signed up, which codes are
 * held, the wallet balance, review verdicts), so tests can run side by side
 * without seeing each other. Requests with no such cookie (the Next server's
 * own) share the world called "server".
 *
 *   POST /__scenario        { session, ...knobs }  start a world afresh
 *   POST /__release         { session, route? }    let held answers go
 *   POST /__transfer-landed { session }            the bank transfer arrived
 *   GET  /__state?session=  what happened in that world (for assertions)
 *   GET  /__health          "ok" once the server is up
 *
 * The knobs are listed at DEFAULT_SCENARIO below. e2e/support/api.ts wraps
 * all of this for the specs.
 *
 * Sign-in is a cookie, as on the real backend: `lodge_customer=<uid>` for
 * customers, `lodge_admin=<username>` for admins, `lodge_ops=<id>` for
 * operators, all HttpOnly, and each only counts with the matching
 * `X-Lodge-Client` header (site / admin / operations).
 *
 * No dependencies: `node e2e/mock-api.mjs`. Port 4010 unless MOCK_API_PORT.
 */

import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.MOCK_API_PORT || 4010);
// The only origin allowed to call with cookies: the website under test.
const SITE_ORIGIN = process.env.MOCK_SITE_ORIGIN || "http://localhost:3100";

function fixture(name) {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${name}.json`, import.meta.url)), "utf8"));
}

const DIRECTORY = fixture("directory");
const PLANS = fixture("plans");
const CUSTOMERS = fixture("customers");
const WALLET = fixture("wallet");
const BLOG = fixture("blog");
const LEGAL = fixture("legal");
const ADMINS = fixture("admins");
const OPS = fixture("operations");
const PAYMENTS = fixture("payments");

// ── Scenarios ───────────────────────────────────────────────────────────────

/** Every knob a test can turn, with what it is when a test turns nothing. */
const DEFAULT_SCENARIO = {
  // "default" | "empty" (no hostels at all) | "with-school" (adds a school)
  directory: "default",
  // "default" | "empty" (the hostel sells nothing)
  plans: "default",
  // Codes left per plan key (see fixtures/plans.json), over the fixture's.
  stock: {},
  // "ok" | "sold-out": reserve refuses although the list said in stock
  // (somebody else took the last code a moment ago).
  reserve: "ok",
  // "off" | "funded" | "short" | "new" | "dva-failed" (fixtures/wallet.json)
  wallet: "funded",
  // "ok" | "error" (claim fails, checking again finds the code) |
  // "unfulfilled" (paid, but no code could be issued)
  claim: "ok",
  // "default" | "empty" (no live posts)
  blog: "default",
  // Cover illustrations: "none" | "approved" (readers see them) |
  // "new" (drawn for two live posts, waiting for the superadmin's yes)
  covers: "none",
  // "none" | "returning": the customer already has a TV plan with its MAC
  // address on file, so a TV purchase goes straight to payment. The stand-in
  // then takes the payment but can't put the TV on the network yet.
  tv: "none",
  // Welcome codes at Palm Court (its poster link is WELCOME.token below):
  // "none" (no giveaway: the link is unknown) | "open" | "ended" |
  // "out-of-codes" | "everyone" (open, and not only to new accounts).
  giveaway: "none",
  // Operations: the controllers' state on the operators' dashboard and in the
  // superadmin's reports. "up" | "one-down" (Unity, 12 minutes ago) |
  // "unchecked" (no check has run yet).
  controllers: "up",
  // Operations' network actions (fixtures/operations.json `network`):
  // "off" (every switch off, as every controller starts) | "on" (all four
  // on for Unity, the self-hosted controller; Palm is on the cloud and has none).
  network: "off",
  // Admin › Payment processor (fixtures/payments.json): "default" (one change
  // in the history, one flag to check) | "fresh" (as the migration leaves it:
  // no history, nothing to check, no payment or webhook yet).
  payments: "default",
  // The backend's lockdown switch (GET /api/service-status).
  maintenance: false,
  // Routes to break: [{ route: "GET /api/hostels", status: 500, times: 1 }]
  // or { route, drop: true } to cut the connection. `times` left out = always.
  fail: [],
  // Routes whose answer waits until POST /__release: ["GET /api/hostels"].
  hold: [],
};

/** The one giveaway the stand-in knows: Palm Court's, behind this poster link. */
const WELCOME = {
  token: "palm-court-poster-1",
  hostel: "Palm Court",
  gives: "2GB for 1 day, up to 3 devices",
  code: "WELC7Q2M",
  endsAt: "2026-11-29T22:59:59Z",
};

const sessions = new Map();

function freshSession(knobs = {}) {
  const scenario = { ...DEFAULT_SCENARIO, ...knobs };
  const walletState = WALLET.states[scenario.wallet] ?? WALLET.states.funded;
  return {
    scenario,
    failCounts: {},
    held: [],
    log: [],
    counter: 0,
    // Accounts made during the test, by uid, and changes to any profile.
    signups: {},
    profilePatches: {},
    passwords: {},
    // Held codes, by reservation id.
    reservations: {},
    // Codes issued, by payment reference (so a second claim gets the same one).
    claims: {},
    // Welcome codes claimed, by uid (one each, ever).
    welcomeClaims: {},
    // Wallet / bank-transfer orders, by pending id.
    orders: {},
    walletBalanceKobo: walletState.available ? walletState.balanceKobo : 0,
    walletActivity: walletState.available ? [...walletState.activity] : [],
    dvaOpened: false,
    // Blog review desk: verdicts and unpublished edits, by slug.
    reviews: structuredClone(BLOG.reviews),
    drafts: {},
    coversApproved: scenario.covers === "approved",
    // Operations: the operators, their links, what they did and wrote.
    ops: freshOperations(scenario),
  };
}

function sessionOf(id) {
  if (!sessions.has(id)) sessions.set(id, freshSession());
  return sessions.get(id);
}

// ── Small helpers ───────────────────────────────────────────────────────────

function cookiesOf(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) out[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim());
  }
  return out;
}

async function bodyOf(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** An answer: status, JSON body, and any cookies to set or clear. */
function answer(status, body, cookies = []) {
  return { status, body, cookies };
}

/** The backend's error contract: {"error", "code"} (engineering standard B3). */
function apiError(status, message, code, extra = {}) {
  return answer(status, { error: message, ...(code ? { code } : {}), ...extra });
}

function setCookie(name, value) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`;
}

function clearCookie(name) {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function slugOf(name) {
  return name.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

// ── Directory and plans ─────────────────────────────────────────────────────

function directoryOf(session) {
  const kind = session.scenario.directory;
  if (kind === "empty") return { hostels: [], collages: [], schools: [] };
  if (kind === "with-school") {
    return {
      hostels: [...DIRECTORY.hostels, ...DIRECTORY.withSchool.hostels],
      collages: [...DIRECTORY.collages, ...DIRECTORY.withSchool.collages],
      schools: [...DIRECTORY.withSchool.schools],
    };
  }
  return { hostels: DIRECTORY.hostels, collages: DIRECTORY.collages, schools: DIRECTORY.schools };
}

/** Plan ids are "<hostel-slug>--<plan key>", so one catalogue serves every hostel. */
function planId(hostelName, key) {
  return `${slugOf(hostelName)}--${key}`;
}

function planKeyOf(id) {
  return String(id || "").split("--")[1] || "";
}

function planByKey(key) {
  return PLANS.plans.find((plan) => plan.key === key);
}

function plansFor(session, hostelName) {
  if (session.scenario.plans === "empty") return [];
  return PLANS.plans.map(({ key, ...plan }) => ({
    id: planId(hostelName, key),
    ...plan,
    source: "local",
    controllerId: null,
    poolKey: key,
    entitlementKey: null,
    eligible: true,
    enabled: true,
    priceResolved: true,
    priceSource: null,
  }));
}

/** Codes left for a plan: the scenario's figure or the fixture's, less the ones held or sold in this test. */
function stockOf(session, id) {
  const key = planKeyOf(id);
  const base = session.scenario.stock[key] ?? PLANS.stock[key] ?? 0;
  const taken = Object.values(session.reservations).filter((r) => r.planId === id && !r.released).length;
  return Math.max(base - taken, 0);
}

// ── Customers ───────────────────────────────────────────────────────────────

function fixtureCustomer(uid) {
  return Object.values(CUSTOMERS.customers).find((c) => c.uid === uid);
}

/** The account with this uid as this test sees it, or null. */
function customerOf(session, uid) {
  const base = fixtureCustomer(uid) ?? session.signups[uid];
  return base ? { ...base, ...(session.profilePatches[uid] ?? {}) } : null;
}

function customerByEmail(session, email) {
  const wanted = String(email || "").trim().toLowerCase();
  const all = [...Object.values(CUSTOMERS.customers), ...Object.values(session.signups)];
  const found = all.find((c) => c.email === wanted);
  return found ? customerOf(session, found.uid) : null;
}

function passwordOf(session, uid) {
  return session.passwords[uid] ?? CUSTOMERS.password;
}

/** Who is signed in on this request (the cookie only counts from the site). */
function signedInCustomer(req, session) {
  if (req.headers["x-lodge-client"] !== "site") return null;
  const uid = cookiesOf(req).lodge_customer;
  return uid ? customerOf(session, uid) : null;
}

function signedInAdmin(req) {
  if (req.headers["x-lodge-client"] !== "admin") return null;
  return ADMINS.admins[cookiesOf(req).lodge_admin] ?? null;
}

const NOT_SIGNED_IN = () => apiError(401, "Not signed in.", "NOT_SIGNED_IN");

// ── Operations (backend/app/routers/operations*.py, admin_operators.py) ─────

function freshOperations(scenario) {
  const now = Date.now();
  const operators = structuredClone(OPS.operators).map((op) =>
    // A waiting invitation is always 1 day old with 2 to run, whatever day the tests run.
    op.status === "invited"
      ? { ...op, invitedAt: new Date(now - 86_400_000).toISOString(), inviteExpiresAt: new Date(now + 2 * 86_400_000).toISOString() }
      : op,
  );
  const log = [];
  let id = 50;
  for (const outage of [...OPS.outages].reverse()) {
    log.unshift({ id: ++id, at: outage.startedAt, kind: "outage", actor: "system", operatorId: null, hostel: null, controllerId: outage.controllerId, action: "controller_down", target: outage.controllerName, result: "info", errorCode: null, detail: {} });
    log.unshift({ id: ++id, at: outage.endedAt, kind: "outage", actor: "system", operatorId: null, hostel: null, controllerId: outage.controllerId, action: "controller_up", target: outage.controllerName, result: "info", errorCode: null, detail: { durationSeconds: outage.durationSeconds } });
  }
  // The device watch's entries (backend app/services/device_watch.py): an access point off and back.
  log.unshift({ id: ++id, at: new Date(now - 40 * 60_000).toISOString(), kind: "outage", actor: "system", operatorId: null, hostel: null, controllerId: "ctl_unity", action: "device_down", target: "Block C", result: "info", errorCode: null, detail: { kind: "access_point", device: "··0A:03" } });
  log.unshift({ id: ++id, at: new Date(now - 28 * 60_000).toISOString(), kind: "outage", actor: "system", operatorId: null, hostel: null, controllerId: "ctl_unity", action: "device_up", target: "Block C", result: "info", errorCode: null, detail: { kind: "access_point", device: "··0A:03", offSeconds: 720 } });
  const switches = Object.fromEntries(OPS.controllers.map((c) => [c.id, []]));
  if (scenario.network === "on" || scenario.network === "big") switches.ctl_unity = ["devices", "clients", "wan", "ssid"];
  const network = structuredClone(OPS.network.ctl_unity);
  if (scenario.network === "big") {
    // A controller the size of the owner's biggest: 51 devices, 6 of them off.
    for (let i = 0; i < 45; i++) {
      const off = i < 5;
      network.devices.push({ mac: `50-91-E3-0B-${String(i).padStart(2, "0")}-01`, name: `Room ${101 + i}`, kind: "access_point", model: "EAP110", online: !off, offlineMinutes: off ? 30 + i : undefined, people: off ? 0 : (i * 7) % 23 });
    }
  }
  for (const device of network.devices) {
    device.offlineSince = device.online ? null : new Date(now - device.offlineMinutes * 60_000).toISOString();
    delete device.offlineMinutes;
  }
  return { operators, links: structuredClone(OPS.links), log, reports: structuredClone(OPS.selfReports), nextId: 100, switches, network: { ctl_unity: network } };
}

/** Every hostel on the operator's controllers, as the backend's
 * operator_scope.hostel_ids reads it (migration 0023). In the fixture's
 * order here; the backend sorts by name, which the console doesn't rely on. */
function opHostelIds(op) {
  return op.controllers.flatMap((controllerId) => OPS.hostels.filter((h) => h.controllerId === controllerId).map((h) => h.id));
}

/** Every controller, with its hostels' names: the superadmin's picker. */
function opsControllers() {
  return [...OPS.controllers]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, hostels: OPS.hostels.filter((h) => h.controllerId === c.id).map((h) => h.name) }));
}

function opsHostels(ids, session) {
  return ids
    .map((id) => OPS.hostels.find((h) => h.id === id))
    .filter(Boolean)
    .map((h) => ({ ...h, actions: session ? session.ops.switches[h.controllerId] ?? [] : [] }));
}

function operatorById(session, id) {
  return session.ops.operators.find((op) => op.id === Number(id)) ?? null;
}

function signedInOperator(req, session) {
  if (req.headers["x-lodge-client"] !== "operations") return null;
  const op = operatorById(session, cookiesOf(req).lodge_ops);
  return op && op.status === "active" ? op : null;
}

function operatorProfile(op, session) {
  return { id: op.id, username: op.username, name: op.name, email: op.email, guideSeen: op.guideSeen, hostels: opsHostels(opHostelIds(op), session) };
}

function operatorSession(op, session) {
  return answer(200, { success: true, expiresAt: Math.floor(Date.now() / 1000) + 8 * 3600, operator: operatorProfile(op, session) }, [setCookie("lodge_ops", String(op.id))]);
}

/**
 * The operator's hostel and its controller's network, if `needs` is on there.
 * Otherwise the backend's refusal: "not found" for someone else's hostel,
 * ACTION_NOT_AVAILABLE for a switch that is off.
 */
function withNetwork(op, session, hostelId, needs, then) {
  const hostel = opHostelIds(op).includes(hostelId) ? opsHostels([hostelId], session)[0] : null;
  if (!hostel) return apiError(404, "We couldn't find that hostel.", "HOSTEL_NOT_FOUND");
  const allowed = Array.isArray(needs) ? needs.some((n) => hostel.actions.includes(n)) : hostel.actions.includes(needs);
  if (!allowed) return apiError(404, "That isn't available for this hostel.", "ACTION_NOT_AVAILABLE");
  return then(hostel, session.ops.network[hostel.controllerId]);
}

function networkAction(session, op, hostel, action, target, detail = {}) {
  opsLog(session, { actor: `operator:${op.id}`, operatorId: op.id, hostel: hostel.name, controllerId: hostel.controllerId, action, target, detail });
  return answer(200, { success: true });
}

function macTail(mac) {
  const pairs = mac.split("-");
  return `··${pairs[4]}:${pairs[5]}`;
}

/** What the superadmin's Network actions page lists: controllers that can take them. */
function switchesJson(session, controller) {
  return {
    id: controller.id,
    name: controller.name,
    hostels: OPS.hostels.filter((h) => h.controllerId === controller.id).map((h) => h.name),
    // An online controller offers Devices and People only (backend omada_ops.SUPPORTED).
    supported: controller.connection === "self_hosted" ? ["devices", "clients", "wan", "ssid"] : ["devices", "clients"],
    on: session.ops.switches[controller.id] ?? [],
  };
}

function opsLog(session, entry) {
  session.ops.log.unshift({ id: ++session.ops.nextId, at: new Date().toISOString(), kind: "action", actor: "system", operatorId: null, hostel: null, controllerId: null, target: null, result: "ok", errorCode: null, detail: {}, ...entry });
}

function asOperator(req, session, then) {
  const op = signedInOperator(req, session);
  return op ? then(op) : apiError(401, "Please sign in to continue.", "operator_auth_required");
}

/** Each controller's state, as the minute-by-minute check left it in this world. */
function controllerStates(session) {
  const twelveMinutesAgo = new Date(Date.now() - 12 * 60_000).toISOString();
  const states = {};
  for (const controller of OPS.controllers) {
    if (session.scenario.controllers === "unchecked") states[controller.id] = { state: "unknown", since: null, checkedAt: null };
    else if (session.scenario.controllers === "one-down" && controller.id === "ctl_unity") states[controller.id] = { state: "down", since: twelveMinutesAgo, checkedAt: new Date().toISOString() };
    else states[controller.id] = { state: "up", since: "2026-12-01T05:44:00Z", checkedAt: new Date().toISOString() };
  }
  return states;
}

function adminOperatorJson(op) {
  const expired = op.status === "invited" && op.inviteExpiresAt && new Date(op.inviteExpiresAt).getTime() < Date.now();
  return {
    id: op.id,
    email: op.email,
    name: op.name,
    username: op.username,
    status: expired ? "inviteExpired" : op.status,
    controllers: op.controllers.map((id) => opsControllers().find((c) => c.id === id)).filter(Boolean),
    invitedAt: op.invitedAt ?? null,
    invitedBy: "admin:ifeoma",
    inviteExpiresAt: op.status === "invited" ? op.inviteExpiresAt ?? null : null,
    acceptedAt: op.acceptedAt ?? null,
    lastSeenAt: op.lastSeenAt ?? null,
  };
}

function adminChange(session, admin, op, action) {
  opsLog(session, { kind: "admin", actor: `admin:${admin.username}`, operatorId: op?.id ?? null, action, target: op?.email ?? null, result: "ok" });
}

/** Where Palm Court's giveaway stands in this world, or null when there is none. */
function welcomeStatus(session) {
  return { none: null, open: "open", everyone: "open", ended: "ended", "out-of-codes": "out_of_codes" }[
    session.scenario.giveaway
  ];
}

const WELCOME_NOT_FOUND = () =>
  apiError(
    404,
    "This welcome code link is no longer in use. Ask the Lodge Internet team at your hostel for the new poster.",
    "GIVEAWAY_NOT_FOUND",
  );

/**
 * May this account still move hostel? The backend's rule: once, and only
 * before its first purchase. (An account with no hostel yet can always set one.)
 */
function hostelChangeOpen(customer) {
  return !customer.hostelId || (!customer.hostelChanged && (customer.purchases ?? []).length === 0);
}

function profileOf(customer) {
  return {
    id: customer.uid,
    email: customer.email,
    displayName: customer.displayName,
    hostelId: customer.hostelId,
    hostelSlug: customer.hostelSlug,
    collageSlug: customer.collageSlug || null,
    emailVerified: customer.emailVerified,
    hasPhone: Boolean(customer.phone),
    hostelChangeAvailable: hostelChangeOpen(customer),
    createdAt: "2026-09-01T08:00:00Z",
    updatedAt: "2026-11-01T08:00:00Z",
  };
}

// ── Wallet ──────────────────────────────────────────────────────────────────

function walletOf(session, customer) {
  const state = WALLET.states[session.scenario.wallet] ?? WALLET.states.funded;
  if (!state.available) return { available: false };
  const hasDva = state.hasDva || session.dvaOpened;
  return {
    available: true,
    balanceKobo: session.walletBalanceKobo,
    dva: hasDva ? dvaOf(customer) : null,
    dvaFailed: state.dvaFailed && !session.dvaOpened,
    hasPhone: state.hasPhone && Boolean(customer.phone),
    activity: session.walletActivity,
  };
}

function dvaOf(customer) {
  return { ...WALLET.dva, account_name: `LODGE INTERNET / ${String(customer.displayName || customer.email).toUpperCase()}` };
}

function walletIsOn(session) {
  return (WALLET.states[session.scenario.wallet] ?? WALLET.states.funded).available;
}

/** A paid code order, in the shape both the wallet and the transfer routes answer with. */
function readyOrder(session, order) {
  const plan = planByKey(planKeyOf(order.planId));
  return {
    status: "ready",
    type: "data",
    code: PLANS.codes[plan.key],
    planName: plan.name,
    purchaseId: `pur_${order.pendingId}`,
    pendingId: order.pendingId,
    balanceKobo: session.walletBalanceKobo,
  };
}

// ── Blog ────────────────────────────────────────────────────────────────────

const SECTION_TITLE = Object.fromEntries(BLOG.sections.map((s) => [s.key, s.title]));

/** Where readers fetch a post's approved cover, or null. The `v` changes with the drawing. */
function coverOf(session, post) {
  return session.coversApproved && post.coverSvg ? `/api/blog/${post.slug}/cover.svg?v=${post.contentHash}` : null;
}

/** A live post whose words are approved and only the cover is new. */
function coverOnly(session, post) {
  return (
    session.scenario.covers === "new" &&
    !session.coversApproved &&
    Boolean(post.coverSvg) &&
    session.reviews[post.slug].status === "live" &&
    !session.drafts[post.slug]
  );
}

function summaryOf(post, review) {
  return {
    slug: post.slug,
    title: post.title,
    summary: post.summary,
    section: post.section,
    sectionTitle: SECTION_TITLE[post.section],
    audience: post.audience,
    checked: post.checked,
    published: review.published,
    updated: review.updated,
  };
}

/** Posts readers can see: those with a published date in this world's reviews. */
function livePosts(session) {
  if (session.scenario.blog === "empty") return [];
  return BLOG.posts
    .filter((post) => session.reviews[post.slug]?.published)
    .sort((a, b) => session.reviews[b.slug].published.localeCompare(session.reviews[a.slug].published));
}

/** The writing format the review editor shows: blocks as plain text. */
function bodyFromBlocks(blocks) {
  return blocks
    .map((block) => {
      if (block.type === "h2") return `## ${block.text}`;
      if (block.type === "h3") return `### ${block.text}`;
      if (block.type === "quote") return `> ${block.text}`;
      if (block.type === "ul") return block.items.map((item) => `- ${item}`).join("\n");
      if (block.type === "ol") return block.items.map((item, i) => `${i + 1}. ${item}`).join("\n");
      if (block.type === "code") return "```" + block.lang + "\n" + block.text + "\n```";
      if (block.type === "hostels") return "{{hostels}}";
      return block.text;
    })
    .join("\n\n");
}

/** The other way: the editor's text back into blocks (blank line between each). */
function blocksFromBody(body) {
  const blocks = [];
  for (const chunk of String(body).replace(/\r/g, "").split(/\n{2,}/)) {
    const text = chunk.trim();
    if (!text) continue;
    const lines = text.split("\n");
    if (text.startsWith("```")) {
      blocks.push({ type: "code", lang: lines[0].slice(3).trim() || "text", text: lines.slice(1).filter((l) => l !== "```").join("\n") });
    } else if (text === "{{hostels}}") blocks.push({ type: "hostels" });
    else if (text.startsWith("### ")) blocks.push({ type: "h3", text: text.slice(4) });
    else if (text.startsWith("## ")) blocks.push({ type: "h2", text: text.slice(3) });
    else if (text.startsWith("> ")) blocks.push({ type: "quote", text: text.slice(2) });
    else if (lines.every((l) => l.startsWith("- "))) blocks.push({ type: "ul", items: lines.map((l) => l.slice(2)) });
    else if (lines.every((l) => /^\d+\.\s/.test(l))) blocks.push({ type: "ol", items: lines.map((l) => l.replace(/^\d+\.\s/, "")) });
    else blocks.push({ type: "p", text: lines.join(" ") });
  }
  return blocks;
}

// The backend's "never publish" patterns that matter to these tests
// (backend/app/blog/checks.py): a price or a phone number in a post.
const NEVER_PUBLISH = [
  [/₦\s?\d[\d,]*|\bNGN\s?\d[\d,]*|\d[\d,]*\s?naira\b/i, "a naira amount"],
  [/(?:\+?234|\b0)[789][01]\d{8}\b/, "a phone number"],
];

function problemsIn(title, summary, blocks) {
  const texts = [title, summary];
  for (const block of blocks) {
    if (block.text) texts.push(block.text);
    if (block.items) texts.push(...block.items);
  }
  const whole = texts.join("\n");
  const found = [];
  for (const [pattern, what] of NEVER_PUBLISH) {
    const match = whole.match(pattern);
    if (match) found.push(`contains ${what}: '${match[0]}'`);
  }
  return found;
}

function reviewRow(session, post) {
  const review = session.reviews[post.slug];
  const draft = session.drafts[post.slug];
  return {
    ...summaryOf(post, review),
    note: post.note,
    covers: post.covers,
    contentHash: post.contentHash,
    // A new cover on a live post is an update waiting for a yes, like new words.
    status: coverOnly(session, post) ? "update" : review.status,
    hasCover: Boolean(post.coverSvg),
    coverOnly: coverOnly(session, post),
    reviewNote: review.reviewNote,
    reviewedBy: review.reviewedBy,
    reviewedAt: review.reviewedAt,
    edited: Boolean(draft),
    draftStale: false,
  };
}

/** One post on the review desk: as it would go live, with any unpublished edits applied. */
function reviewPage(session, post) {
  const draft = session.drafts[post.slug];
  const title = draft ? draft.title : post.title;
  const summary = draft ? draft.summary : post.summary;
  const blocks = draft ? blocksFromBody(draft.body) : post.blocks;
  return {
    ...reviewRow(session, post),
    title,
    summary,
    blocks,
    coverSvg: post.coverSvg ?? null,
    editor: { title, summary, body: draft ? draft.body : bodyFromBlocks(post.blocks) },
    problems: problemsIn(title, summary, blocks),
  };
}

// ── Routes ──────────────────────────────────────────────────────────────────
// One function per route, keyed "METHOD /path". `:slug` matches one segment.
// Each gets { req, session, query, body, params } and returns answer(...).

const routes = {
  // ── Site-wide ─────────────────────────────────────────────────────────────
  "GET /api/service-status": ({ session }) =>
    answer(200, {
      locked: session.scenario.maintenance,
      message: session.scenario.maintenance ? "We are upgrading the network tonight. Back by 6 am." : "",
    }),

  // ── Hostel directory ──────────────────────────────────────────────────────
  "GET /api/hostels": ({ session }) => answer(200, { hostels: directoryOf(session).hostels }),
  "GET /api/hostel-collages": ({ session }) => answer(200, { collages: directoryOf(session).collages }),
  "GET /api/hostel-schools": ({ session }) => answer(200, { schools: directoryOf(session).schools }),
  "GET /api/support-contacts": ({ query }) =>
    query.get("hostelId")
      ? answer(200, { contacts: DIRECTORY.supportContacts })
      : apiError(400, "hostelId query parameter is required"),

  // ── Plans and stock ───────────────────────────────────────────────────────
  "GET /api/data-plans": ({ session, query }) => {
    const hostel = query.get("hostel");
    if (!hostel) return apiError(400, "hostel query parameter is required");
    const kind = query.get("kind");
    const plans = plansFor(session, hostel).filter((plan) =>
      kind === "all" ? true : kind === "tv" ? plan.planType === "tv" : plan.planType !== "tv",
    );
    return answer(200, { plans: plans.sort((a, b) => a.price - b.price) });
  },

  "POST /api/data-codes/check-availability": ({ session, body }) => {
    if (!body.planId) return apiError(400, "Missing planId");
    if (!body.hostel) return apiError(400, "Missing hostel");
    const count = stockOf(session, body.planId);
    return answer(200, { available: count > 0, count });
  },

  "GET /api/checkout/reserve-split": ({ query }) => {
    // The platform's share of this price, in kobo, worked out by the server.
    const priceKobo = Math.round(Number(query.get("priceNaira") || 0) * 100);
    return answer(200, {
      subaccountCode: PLANS.reserveSplit.subaccountCode,
      transactionChargeKobo: Math.round((priceKobo * PLANS.reserveSplit.ratePercent) / 100),
    });
  },

  // ── Reserve → pay → claim (the only way a code is issued, P4) ─────────────
  "POST /api/data-codes/reserve": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    if (!body.planId) return apiError(400, "Missing planId");
    if (!body.hostel) return apiError(400, "Missing hostel");
    if (session.scenario.reserve === "sold-out" || stockOf(session, body.planId) === 0) {
      return apiError(409, "Sorry, the last code for this plan was just taken. Please choose another plan.", "NO_CODES");
    }
    // The id is the held code's own document id, reused for every sale of
    // that code (P5), so it looks like a code row and not like an order.
    const reservationId = `dc_${planKeyOf(body.planId)}_${String(++session.counter).padStart(4, "0")}`;
    session.reservations[reservationId] = {
      reservationId,
      planId: body.planId,
      hostel: body.hostel,
      uid: customer.uid,
      released: false,
      claimed: false,
    };
    return answer(200, { reservationId, expiresAt: Date.now() + 60 * 60 * 1000 });
  },

  "POST /api/data-codes/release": ({ req, session, body }) => {
    if (!signedInCustomer(req, session)) return NOT_SIGNED_IN();
    if (!body.reservationId) return apiError(400, "reservationId is required");
    const held = session.reservations[body.reservationId];
    if (!held || held.released || held.claimed) return answer(200, { success: true, released: false });
    held.released = true;
    return answer(200, { success: true, released: true });
  },

  "POST /api/data-codes/claim": ({ req, session, body }) => {
    if (!signedInCustomer(req, session)) return NOT_SIGNED_IN();
    if (!body.planId) return apiError(400, "Missing planId");
    if (!body.paymentRef) return apiError(400, "Missing payment reference.");
    if (session.scenario.claim === "error") return apiError(500, "Failed to claim data code");
    if (session.scenario.claim === "unfulfilled") {
      return apiError(409, "No codes are available for this plan right now.", "NO_CODES");
    }
    return answer(200, { code: issueCode(session, body) });
  },

  "POST /api/data-codes/claim-status": ({ req, session, body }) => {
    if (!signedInCustomer(req, session)) return NOT_SIGNED_IN();
    if (!body.paymentRef) return apiError(400, "Missing payment reference.");
    if (session.scenario.claim === "unfulfilled") {
      return answer(200, { status: "unfulfilled", reason: "no_stock", paymentRef: body.paymentRef });
    }
    return answer(200, { status: "ready", code: issueCode(session, body) });
  },

  "POST /api/data-codes/reveal": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    const code = customer.purchaseCodes?.[body.purchaseId];
    return code ? answer(200, { code }) : apiError(404, "Purchase not found");
  },

  "POST /api/data-codes/resend-email": ({ req, session }) =>
    signedInCustomer(req, session) ? answer(200, { success: true }) : NOT_SIGNED_IN(),

  "POST /api/data-codes/feedback": () => answer(200, { success: true }),

  // ── Customer sign-in ──────────────────────────────────────────────────────
  "GET /api/auth/session": ({ req, session }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    return answer(200, { success: true, userId: customer.uid, email: customer.email });
  },

  "POST /api/auth/login": ({ session, body }) => {
    const customer = customerByEmail(session, body.email);
    if (!body.email || !body.password) return apiError(400, "Email and password are required");
    if (!customer || body.password !== passwordOf(session, customer.uid)) {
      return apiError(401, "Incorrect email or password.", "INVALID_CREDENTIALS");
    }
    return answer(200, { success: true, userId: customer.uid, email: customer.email }, [
      setCookie("lodge_customer", customer.uid),
    ]);
  },

  "POST /api/auth/signup": ({ session, body }) => {
    const email = String(body.email || "").trim().toLowerCase();
    if (!email.includes("@")) return apiError(400, "A valid email address is required", "INVALID_EMAIL");
    if (String(body.password || "").length < 6) return apiError(400, "Password must be at least 6 characters", "WEAK_PASSWORD");
    if (customerByEmail(session, email)) return apiError(409, "An account with this email already exists.", "EMAIL_IN_USE");
    const uid = `cus_new_${++session.counter}`;
    // An account only: the profile arrives with POST /api/auth/register.
    session.signups[uid] = { uid, email, hasProfile: false, purchases: [], purchaseCodes: {}, balances: [] };
    session.passwords[uid] = body.password;
    return answer(200, { success: true, userId: uid, email }, [setCookie("lodge_customer", uid)]);
  },

  "POST /api/auth/logout": () => answer(200, { success: true }, [clearCookie("lodge_customer")]),

  "POST /api/auth/reauth": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return apiError(401, "Your session has expired. Please sign in again.", "INVALID_TOKEN");
    if (body.password !== passwordOf(session, customer.uid)) return apiError(401, "Incorrect email or password.", "INVALID_CREDENTIALS");
    return answer(200, { success: true });
  },

  "DELETE /api/auth/account": ({ req, session }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return apiError(401, "Invalid or expired token.", "INVALID_TOKEN");
    delete session.signups[customer.uid];
    return answer(200, { success: true }, [clearCookie("lodge_customer")]);
  },

  "GET /api/auth/user": ({ req, session, query }) => {
    const uid = query.get("userId");
    if (!uid) return apiError(400, "User ID is required");
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    if (customer.uid !== uid) return apiError(403, "Token does not match user ID.");
    if (customer.hasProfile === false) return apiError(404, "User not found");
    return answer(200, { profile: profileOf(customer), purchases: customer.purchases ?? [] });
  },

  "POST /api/auth/register": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer || customer.uid !== body.userId) return apiError(403, "Token does not match user ID.");
    if (!body.email || !body.hostel) return apiError(400, "User ID, email, and hostel are required");
    if (body.phone && !/^\+?\d{10,13}$/.test(String(body.phone).replace(/[\s\-()]/g, ""))) {
      return apiError(400, "Enter a Nigerian mobile number, e.g. 0803 123 4567.", "INVALID_PHONE");
    }
    const hostel = directoryOf(session).hostels.find((h) => h.name === body.hostel);
    const collage = directoryOf(session).collages.find((c) => c.id === hostel?.collageId);
    session.profilePatches[customer.uid] = {
      hasProfile: true,
      displayName: body.displayName || "",
      hostelId: body.hostel,
      hostelSlug: slugOf(body.hostel),
      collageSlug: collage?.slug ?? null,
      emailVerified: false,
      phone: body.phone || "",
    };
    return answer(200, { success: true, message: "Verification code sent to your email" });
  },

  "POST /api/auth/verify-email": ({ session, body }) => {
    if (!body.userId || !body.code) return apiError(400, "User ID and code are required");
    if (body.code !== CUSTOMERS.verificationCode) {
      return apiError(400, "That code isn't right. Check your email and try again.", "invalid");
    }
    session.profilePatches[body.userId] = { ...(session.profilePatches[body.userId] ?? {}), emailVerified: true };
    return answer(200, { success: true, message: "Email verified successfully" });
  },

  "POST /api/auth/resend-code": ({ session, body }) => {
    const customer = customerByEmail(session, body.email);
    if (!customer) return apiError(404, "No account found for this email address.");
    if (customer.emailVerified) return answer(200, { success: true, alreadyVerified: true });
    return answer(200, { success: true, userId: customer.uid });
  },

  "POST /api/auth/forgot-password": ({ session, body }) => {
    const customer = customerByEmail(session, body.email);
    // An unknown email gets the same "sent" answer, without an id: the real
    // backend doesn't say which addresses have accounts.
    if (!customer) return answer(200, { success: true });
    if (!customer.emailVerified) return answer(403, { success: false, notVerified: true });
    return answer(200, { success: true, userId: customer.uid });
  },

  "POST /api/auth/reset-password": ({ session, body }) => {
    if (!body.userId || !body.code || !body.newPassword) return apiError(400, "userId, code, and newPassword are required");
    if (body.code !== CUSTOMERS.resetCode) return apiError(400, "That code isn't right. Check your email and try again.", "invalid");
    session.passwords[body.userId] = body.newPassword;
    return answer(200, { success: true });
  },

  "PATCH /api/auth/profile": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer || customer.uid !== body.userId) return apiError(403, "Token does not match user ID.");
    if (!body.hostelId) return apiError(400, "hostelId is required");
    if (customer.hostelId === body.hostelId) return answer(200, { success: true, hostelId: body.hostelId });
    if (!hostelChangeOpen(customer)) {
      const why = customer.hostelChanged ? "you've already changed your hostel once" : "you've already bought a plan there";
      return apiError(
        403,
        `Your account belongs to ${customer.hostelId}, and ${why}, so it can't move. Lodge support can help if it's wrong.`,
        "HOSTEL_LOCKED",
      );
    }
    const target = directoryOf(session).hostels.find((h) => h.name === body.hostelId);
    const collage = directoryOf(session).collages.find((c) => c.id === target?.collageId);
    session.profilePatches[customer.uid] = {
      ...(session.profilePatches[customer.uid] ?? {}),
      hostelId: body.hostelId,
      hostelSlug: slugOf(body.hostelId),
      collageSlug: collage?.slug ?? null,
      // Setting a first hostel uses nothing up; moving from one does.
      ...(customer.hostelId ? { hostelChanged: true } : {}),
    };
    return answer(200, { success: true, hostelId: body.hostelId });
  },

  // ── Account ───────────────────────────────────────────────────────────────
  "GET /api/account/balances": ({ req, session }) => {
    const customer = signedInCustomer(req, session);
    return customer ? answer(200, { balances: customer.balances ?? [] }) : NOT_SIGNED_IN();
  },

  "PATCH /api/account/phone": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    const digits = String(body.phone || "").replace(/[\s\-()+]/g, "");
    if (!/^\d{10,13}$/.test(digits)) return apiError(400, "Enter a Nigerian mobile number, e.g. 0803 123 4567.", "INVALID_PHONE");
    session.profilePatches[customer.uid] = { ...(session.profilePatches[customer.uid] ?? {}), phone: digits };
    return answer(200, { phone: digits });
  },

  "POST /api/account/delete": ({ req, session }) =>
    signedInCustomer(req, session) ? answer(200, { success: true }, [clearCookie("lodge_customer")]) : NOT_SIGNED_IN(),

  // ── Welcome codes (the giveaway) ──────────────────────────────────────────
  "GET /api/giveaways/poster/:token": ({ session, params }) => {
    const status = welcomeStatus(session);
    if (!status || params.token !== WELCOME.token) return WELCOME_NOT_FOUND();
    const open = status === "open";
    return answer(200, {
      hostel: WELCOME.hostel,
      status,
      gives: open ? WELCOME.gives : null,
      newAccountsOnly: session.scenario.giveaway !== "everyone",
      endsAt: open ? WELCOME.endsAt : null,
    });
  },

  "GET /api/giveaways/mine": ({ req, session }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return apiError(401, "Sign in to claim your welcome code.", "AUTH_REQUIRED");
    const claim = session.welcomeClaims[customer.uid] ?? null;
    // No code yet: one is on offer when a claim at their own hostel would pass.
    const isNew = Boolean(session.signups[customer.uid]);
    const mayClaim =
      !claim &&
      welcomeStatus(session) === "open" &&
      customer.emailVerified &&
      customer.hostelId === WELCOME.hostel &&
      customer.phone &&
      (isNew || session.scenario.giveaway === "everyone");
    const offer = mayClaim ? { hostel: WELCOME.hostel, gives: WELCOME.gives, auto: isNew } : null;
    return answer(200, { claim, offer });
  },

  "POST /api/giveaways/claim": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return apiError(401, "Sign in to claim your welcome code.", "AUTH_REQUIRED");
    // Asked twice: the same code.
    const mine = session.welcomeClaims[customer.uid];
    if (mine) return answer(200, { claim: mine, alreadyClaimed: true });

    const status = welcomeStatus(session);
    // With no token the claim is at the customer's own hostel (the Account page).
    const here = body.token ? body.token === WELCOME.token : customer.hostelId === WELCOME.hostel;
    if (!status || !here) return WELCOME_NOT_FOUND();
    if (status === "out_of_codes") {
      return apiError(409, `All the welcome codes at ${WELCOME.hostel} have been claimed.`, "GIVEAWAY_OUT_OF_CODES");
    }
    if (status !== "open") return apiError(409, `The welcome codes at ${WELCOME.hostel} have ended.`, "GIVEAWAY_ENDED");
    if (!customer.emailVerified) {
      return apiError(403, "Confirm your email first, then come back for your welcome code.", "EMAIL_NOT_VERIFIED");
    }
    if (customer.hostelId !== WELCOME.hostel) {
      return apiError(
        403,
        `These welcome codes are for residents of ${WELCOME.hostel}. Your account belongs to ${customer.hostelId || "no hostel yet"}.`,
        "GIVEAWAY_WRONG_HOSTEL",
      );
    }
    // "New" here: an account made during the test, not one from the fixtures.
    if (session.scenario.giveaway !== "everyone" && !session.signups[customer.uid]) {
      return apiError(
        403,
        `These welcome codes are for new accounts at ${WELCOME.hostel}. Yours was made before they started.`,
        "GIVEAWAY_NEW_ACCOUNTS_ONLY",
      );
    }
    if (!customer.phone) {
      return apiError(400, "Add your phone number to your account, then claim your welcome code.", "PHONE_REQUIRED");
    }
    const claim = { code: WELCOME.code, gives: WELCOME.gives, hostel: WELCOME.hostel, claimedAt: new Date().toISOString() };
    session.welcomeClaims[customer.uid] = claim;
    return answer(200, { claim, alreadyClaimed: false });
  },

  "GET /api/tv/subscriptions": ({ req, session }) => {
    if (!signedInCustomer(req, session)) return NOT_SIGNED_IN();
    return answer(200, { subscriptions: session.scenario.tv === "returning" ? [CUSTOMERS.tvSubscription] : [] });
  },

  "POST /api/tv/check-device": () => answer(200, { allowed: true }),

  "POST /api/tv/purchase": ({ req, session, body }) => {
    if (!signedInCustomer(req, session)) return NOT_SIGNED_IN();
    if (!body.planId || !body.paymentRef) return apiError(400, "planId and paymentRef are required");
    // Paid, but the controller wouldn't take the TV: the customer is told
    // what happens next, in the server's words.
    return answer(200, {
      success: true,
      subscriptionId: "tv_0008",
      isNewUser: false,
      accessGranted: false,
      message: "We couldn't connect your TV just yet. Our team has been told and will finish it shortly.",
    });
  },

  // ── Wallet and bank transfer ──────────────────────────────────────────────
  "GET /api/wallet": ({ req, session }) => {
    const customer = signedInCustomer(req, session);
    return customer ? answer(200, walletOf(session, customer)) : NOT_SIGNED_IN();
  },

  "POST /api/wallet/dva": ({ req, session }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    if (session.scenario.wallet === "dva-failed") {
      return apiError(503, "The bank couldn't open your account number just now.", "DVA_UNAVAILABLE");
    }
    session.dvaOpened = true;
    return answer(200, { dva: dvaOf(customer) });
  },

  "POST /api/wallet/pay": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    if (!walletIsOn(session)) return apiError(404, "The wallet isn't available.", "WALLET_OFF");
    const plan = planByKey(planKeyOf(body.planId));
    if (!plan) return apiError(404, "Plan not found");
    // Asking twice for the same held code buys it once (P4).
    const already = Object.values(session.orders).find((o) => o.reservationId === body.reservationId && o.paid);
    if (already) return answer(200, readyOrder(session, already));
    const amountKobo = plan.total * 100;
    if (session.walletBalanceKobo < amountKobo) {
      return apiError(402, "Your wallet doesn't have enough for this plan.", "WALLET_SHORT");
    }
    const order = newOrder(session, body, amountKobo);
    payOrder(session, order, plan);
    return answer(200, readyOrder(session, order));
  },

  "POST /api/checkout/dva": ({ req, session, body }) => {
    const customer = signedInCustomer(req, session);
    if (!customer) return NOT_SIGNED_IN();
    if (!walletIsOn(session)) return apiError(404, "The wallet isn't available.", "WALLET_OFF");
    if (session.scenario.wallet === "dva-failed") {
      return apiError(503, "Bank transfer isn't available right now. Please pay by card.", "DVA_UNAVAILABLE");
    }
    const plan = planByKey(planKeyOf(body.planId));
    if (!plan) return apiError(404, "Plan not found");
    const amountKobo = plan.total * 100;
    const order = newOrder(session, body, amountKobo);
    return answer(200, {
      status: "waiting",
      pendingId: order.pendingId,
      reservationId: order.reservationId,
      amountKobo,
      toTransferKobo: Math.max(amountKobo - session.walletBalanceKobo, 0),
      dva: dvaOf(customer),
    });
  },

  "POST /api/checkout/dva/status": ({ req, session, body }) => {
    if (!signedInCustomer(req, session)) return NOT_SIGNED_IN();
    const order = session.orders[body.pendingId];
    if (!order) return apiError(404, "Order not found");
    order.polls += 1;
    if (order.landed && !order.paid) {
      // The transfer tops the wallet up by what was missing, then the order
      // is paid from it, exactly as the real settle step does.
      const plan = planByKey(planKeyOf(order.planId));
      session.walletBalanceKobo = Math.max(session.walletBalanceKobo, order.amountKobo);
      payOrder(session, order, plan);
    }
    if (order.paid) return answer(200, readyOrder(session, order));
    return answer(200, {
      status: "waiting",
      pendingId: order.pendingId,
      toTransferKobo: Math.max(order.amountKobo - session.walletBalanceKobo, 0),
    });
  },

  // ── Blog and legal (also read by the Next server) ─────────────────────────
  "GET /api/blog": ({ session }) =>
    answer(200, {
      sections: BLOG.sections,
      posts: livePosts(session).map((post) => ({ ...summaryOf(post, session.reviews[post.slug]), cover: coverOf(session, post) })),
    }),

  "GET /api/blog/:slug": ({ session, params }) => {
    const post = livePosts(session).find((p) => p.slug === params.slug);
    if (!post) return apiError(404, "Post not found");
    return answer(200, { ...summaryOf(post, session.reviews[post.slug]), cover: coverOf(session, post), blocks: post.blocks });
  },

  "GET /api/blog/:slug/cover.svg": ({ session, params }) => {
    const post = livePosts(session).find((p) => p.slug === params.slug);
    if (!post || !coverOf(session, post)) return apiError(404, "There's no cover for that post.", "BLOG_COVER_NOT_FOUND");
    return { status: 200, body: post.coverSvg, cookies: [], contentType: "image/svg+xml" };
  },

  "GET /api/legal": () =>
    answer(200, { documents: LEGAL.documents.map(({ sections, ...summary }) => summary) }),

  "GET /api/legal/:slug": ({ params }) => {
    const doc = LEGAL.documents.find((d) => d.slug === params.slug);
    if (!doc) return apiError(404, "Page not found");
    return answer(200, { ...doc, company: LEGAL.company, contactEmail: LEGAL.contactEmail });
  },

  "POST /api/waitlist": ({ body }) =>
    body.email && body.whatsappPhone ? answer(200, { success: true }) : apiError(400, "Email and WhatsApp number are required"),

  // ── Admin sign-in and the blog review desk (superadmin only) ──────────────
  "POST /api/admin/login": ({ body }) => {
    const admin = ADMINS.admins[body.username];
    if (!admin || body.password !== ADMINS.password) return apiError(401, "Invalid credentials");
    return answer(200, adminSession(admin), [setCookie("lodge_admin", admin.username)]);
  },

  "POST /api/admin/refresh": ({ req }) => {
    const admin = signedInAdmin(req);
    return admin ? answer(200, adminSession(admin)) : apiError(401, "Your session has expired.");
  },

  "POST /api/admin/logout": () => answer(200, { success: true }, [clearCookie("lodge_admin")]),

  // ── Admin › Transactions, as a partner sees it (admin_transactions.py) ────
  // The split rates every admin's transactions page reads (admin_splits.py's defaults).
  "GET /api/admin/split-config": ({ req }) =>
    signedInAdmin(req)
      ? answer(200, { maintenancePct: 10, paystackPct: 1.5 })
      : apiError(401, "Your session has expired. Please sign in again."),

  // Only the partner view is stood in: their own sales, each with their share
  // and never the gross amount or the customer. dateFrom/dateTo are whole days,
  // inclusive, as the backend reads them.
  "GET /api/admin/transactions": ({ req, query }) => {
    const admin = signedInAdmin(req);
    if (!admin) return apiError(401, "Your session has expired. Please sign in again.");
    if (!admin.isPartner) return apiError(404, "The stand-in has only the partner view of transactions.");
    const from = query.get("dateFrom") ?? "";
    const to = query.get("dateTo") ?? "";
    const rows = partnerSales().filter((sale) => {
      const day = sale.purchasedAt.slice(0, 10);
      return (!from || day >= from) && (!to || day <= to);
    });
    return answer(200, {
      dataPurchases: rows,
      tvPurchases: [],
      partnerView: true,
      totalMatching: rows.length,
      hasMore: false,
      nextCursor: null,
      totalPartnerShare: rows.reduce((sum, sale) => sum + sale.partnerShare, 0),
    });
  },

  "GET /api/admin/blog": ({ req, session }) =>
    asSuperAdmin(req, () =>
      answer(200, {
        sections: BLOG.sections,
        posts: BLOG.posts.map((post) => reviewRow(session, post)),
        broken: BLOG.broken,
      }),
    ),

  "GET /api/admin/blog/:slug": ({ req, session, params }) =>
    asSuperAdmin(req, () => withPost(params.slug, (post) => answer(200, reviewPage(session, post)))),

  "PUT /api/admin/blog/:slug/draft": ({ req, session, params, body }) =>
    asSuperAdmin(req, () =>
      withPost(params.slug, (post) => {
        if (body.contentHash !== post.contentHash) return postChanged();
        if (!String(body.title || "").trim()) return apiError(400, "That edit can't be saved: the title is empty.", "BLOG_EDIT_INVALID");
        session.drafts[post.slug] = {
          title: String(body.title).trim(),
          summary: String(body.summary || "").trim(),
          body: String(body.body || "").replace(/^\n+|\n+$/g, ""),
        };
        return answer(200, reviewPage(session, post));
      }),
    ),

  "DELETE /api/admin/blog/:slug/draft": ({ req, session, params }) =>
    asSuperAdmin(req, () =>
      withPost(params.slug, (post) => {
        delete session.drafts[post.slug];
        return answer(200, reviewPage(session, post));
      }),
    ),

  "POST /api/admin/blog/:slug/approve": ({ req, session, params, body }) =>
    asSuperAdmin(req, (admin) =>
      withPost(params.slug, (post) => {
        if (body.contentHash !== post.contentHash) return postChanged();
        const page = reviewPage(session, post);
        if (page.problems.length > 0) {
          return apiError(422, `This can't go live yet: ${page.problems.join("; ")}.`, "BLOG_POST_BREAKS_RULES");
        }
        const review = session.reviews[post.slug];
        Object.assign(review, {
          status: "live",
          published: review.published ?? BLOG.today,
          updated: BLOG.today,
          reviewNote: null,
          reviewedBy: admin.username,
          reviewedAt: `${BLOG.today}T12:00:00+00:00`,
        });
        delete session.drafts[post.slug];
        return answer(200, reviewRow(session, post));
      }),
    ),

  "POST /api/admin/blog-covers/approve": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const approved = BLOG.posts.filter((post) => coverOnly(session, post)).map((post) => post.slug);
      session.coversApproved = true;
      return answer(200, { approved, left: [] });
    }),

  "POST /api/admin/blog/:slug/reject": ({ req, session, params, body }) =>
    asSuperAdmin(req, (admin) =>
      withPost(params.slug, (post) => {
        if (body.contentHash !== post.contentHash) return postChanged();
        const note = String(body.note || "").trim();
        if (!note) return apiError(400, "Say what needs to change, so the post can be fixed.", "BLOG_NOTE_REQUIRED");
        Object.assign(session.reviews[post.slug], {
          status: "rejected",
          reviewNote: note,
          reviewedBy: admin.username,
          reviewedAt: `${BLOG.today}T12:00:00+00:00`,
        });
        return answer(200, reviewRow(session, post));
      }),
    ),

  "POST /api/admin/blog/:slug/unpublish": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) =>
      withPost(params.slug, (post) => {
        Object.assign(session.reviews[post.slug], {
          status: "waiting",
          published: null,
          updated: null,
          reviewNote: "Taken off the blog",
          reviewedBy: admin.username,
          reviewedAt: `${BLOG.today}T12:00:00+00:00`,
        });
        return answer(200, reviewRow(session, post));
      }),
    ),

  // ── Operations: the operators' console ───────────────────────────────────
  "POST /api/operations/invite/check": ({ session, body }) => {
    const link = session.ops.links[body.token];
    const op = link && operatorById(session, link.operatorId);
    if (!op) return apiError(410, "This link has already been used, or a newer one was sent. Sign in with your username and password, or ask for a new link.", "LINK_INVALID");
    if (op.status === "suspended") return apiError(403, "This account has been paused. Speak to the person who added you.", "ACCOUNT_SUSPENDED");
    if (link.expired) return apiError(410, "This link has expired. Ask the person who added you to send a new one.", "LINK_EXPIRED");
    return answer(200, { success: true, email: op.email, name: op.name, username: op.username, hostels: opsHostels(opHostelIds(op)).map((h) => h.name), expiresAt: null });
  },

  "POST /api/operations/invite/accept": ({ session, body }) => {
    const link = session.ops.links[body.token];
    const op = link && !link.expired ? operatorById(session, link.operatorId) : null;
    const username = String(body.username || "").trim().toLowerCase();
    if (op && !op.username && !/^[a-z][a-z0-9._-]{2,29}$/.test(username))
      return apiError(400, "Usernames are 3 to 30 letters or numbers, starting with a letter. Dots, dashes and underscores are fine.", "USERNAME_INVALID");
    if (String(body.password || "").length < 8) return apiError(400, "Use at least 8 characters for your password.", "PASSWORD_SHORT");
    if (body.password !== body.confirmPassword) return apiError(400, "The two passwords don't match.", "PASSWORD_MISMATCH");
    if (!op) return apiError(410, "This link has already been used, or a newer one was sent. Sign in with your username and password, or ask for a new link.", "LINK_INVALID");
    if (!op.username && session.ops.operators.some((other) => other.username === username))
      return apiError(409, "That username is taken. Try another.", "USERNAME_TAKEN");
    const firstTime = !op.username;
    Object.assign(op, { username: op.username || username, password: body.password, status: "active", acceptedAt: op.acceptedAt || new Date().toISOString() });
    delete session.ops.links[body.token]; // a link works once
    opsLog(session, { actor: `operator:${op.id}`, operatorId: op.id, action: firstTime ? "invite_accepted" : "password_reset", target: op.username });
    return operatorSession(op, session);
  },

  "POST /api/operations/login": ({ session, body }) => {
    const username = String(body.username || "").trim().toLowerCase();
    if (!username || !body.password) return apiError(400, "Enter your username and password.", "FIELDS_REQUIRED");
    const op = session.ops.operators.find((o) => o.username === username);
    if (!op || body.password !== (op.password ?? OPS.password)) return apiError(401, "That username and password don't match.", "INVALID_CREDENTIALS");
    if (op.status !== "active") return apiError(403, "This account has been paused. Speak to the person who added you.", "ACCOUNT_SUSPENDED");
    opsLog(session, { actor: `operator:${op.id}`, operatorId: op.id, action: "signed_in" });
    return operatorSession(op, session);
  },

  "POST /api/operations/refresh": ({ req, session }) => asOperator(req, session, (op) => operatorSession(op, session)),
  "POST /api/operations/logout": () => answer(200, { success: true }, [clearCookie("lodge_ops")]),
  "GET /api/operations/me": ({ req, session }) => asOperator(req, session, (op) => answer(200, { success: true, operator: operatorProfile(op, session) })),

  "POST /api/operations/guide/seen": ({ req, session }) =>
    asOperator(req, session, (op) => {
      op.guideSeen = true;
      return answer(200, { success: true });
    }),

  "GET /api/operations/dashboard": ({ req, session }) =>
    asOperator(req, session, (op) => {
      const states = controllerStates(session);
      const hostels = opsHostels(opHostelIds(op), session).map((h) => ({ id: h.id, name: h.name, controller: states[h.controllerId], actions: h.actions }));
      return answer(200, {
        success: true,
        hostels,
        attention: hostels.filter((h) => h.controller.state === "down").map((h) => ({ kind: "controller_down", hostelId: h.id, hostel: h.name, since: h.controller.since })),
        recent: session.ops.log.filter((e) => e.operatorId === op.id && e.kind === "action").slice(0, 5),
      });
    }),

  "GET /api/operations/hostels/:id/wifi-password": ({ req, session, params }) =>
    asOperator(req, session, (op) => {
      const hostel = opHostelIds(op).includes(params.id) ? opsHostels([params.id])[0] : null;
      if (!hostel) return apiError(404, "That hostel isn't one of yours.", "HOSTEL_NOT_FOUND");
      opsLog(session, { actor: `operator:${op.id}`, operatorId: op.id, hostel: hostel.name, action: "wifi_password_viewed" });
      return answer(200, { success: true, hostel: hostel.name, password: OPS.wifiPasswords[hostel.id] ?? "" });
    }),

  "POST /api/operations/codes/lookup": ({ req, session, body }) =>
    asOperator(req, session, (op) => {
      const code = String(body.code || "").trim().replace(/[\s-]/g, "");
      if (!code) return apiError(400, "Type the code the customer gave you.", "CODE_REQUIRED");
      const found = OPS.codes[code];
      const mine = found && opsHostels(opHostelIds(op)).some((h) => h.name === found.hostel);
      const codeMask = `****${code.slice(-4)}`;
      opsLog(session, { actor: `operator:${op.id}`, operatorId: op.id, hostel: mine ? found.hostel : null, action: "code_looked_up", target: codeMask });
      return mine ? answer(200, { success: true, inUse: true, ...found }) : answer(200, { success: true, inUse: false, codeMask });
    }),

  "POST /api/operations/reports": ({ req, session, body }) =>
    asOperator(req, session, (op) => {
      if (!String(body.title || "").trim()) return apiError(400, "Give your report a short title.", "TITLE_REQUIRED");
      if (!String(body.body || "").trim()) return apiError(400, "Say what happened.", "BODY_REQUIRED");
      const hostel = body.hostelId ? opsHostels([body.hostelId])[0]?.name ?? null : null;
      const report = { id: ++session.ops.nextId, operatorId: op.id, operatorName: op.name, hostel, title: String(body.title).trim(), body: String(body.body).trim(), createdAt: new Date().toISOString(), readAt: null, readBy: null };
      session.ops.reports.unshift(report);
      opsLog(session, { actor: `operator:${op.id}`, operatorId: op.id, hostel, action: "report_submitted", target: report.title });
      return answer(200, { success: true, report: { id: report.id, hostel, title: report.title, body: report.body, createdAt: report.createdAt, read: false } });
    }),

  "GET /api/operations/reports": ({ req, session }) =>
    asOperator(req, session, (op) =>
      answer(200, {
        success: true,
        reports: session.ops.reports
          .filter((r) => r.operatorId === op.id)
          .map((r) => ({ id: r.id, hostel: r.hostel, title: r.title, body: r.body, createdAt: r.createdAt, read: Boolean(r.readAt) })),
      }),
    ),

  // ── Operations: the network (backend/app/routers/operations_network.py) ──

  "GET /api/operations/overview": ({ req, session }) =>
    asOperator(req, session, (op) => {
      const states = controllerStates(session);
      const byController = new Map();
      for (const hostel of opsHostels(opHostelIds(op), session)) {
        if (!hostel.actions.includes("devices")) continue;
        const entry = byController.get(hostel.controllerId) ?? { id: hostel.controllerId, hostels: [], ...states[hostel.controllerId] };
        entry.hostels.push({ id: hostel.id, name: hostel.name });
        byController.set(hostel.controllerId, entry);
      }
      const controllers = [...byController.values()].map(({ checkedAt: _checked, ...entry }) => ({
        ...entry,
        devices: entry.state === "down" ? null : session.ops.network[entry.id].devices,
        error: null,
      }));
      return answer(200, { success: true, controllers });
    }),
  "GET /api/operations/hostels/:id/devices": ({ req, session, params }) =>
    asOperator(req, session, (op) => withNetwork(op, session, params.id, "devices", (_h, net) => answer(200, { success: true, devices: net.devices }))),

  "POST /api/operations/hostels/:id/devices/:mac/restart": ({ req, session, params, body }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, "devices", (hostel, net) => {
        if (body.confirm !== true) return apiError(400, "Confirm this first.", "CONFIRM_REQUIRED");
        const device = net.devices.find((d) => d.mac === params.mac);
        if (!device) return apiError(404, "We couldn't find that device.", "DEVICE_NOT_FOUND");
        if (!device.online) return apiError(409, "That device is offline, so it can't be restarted from here. Check its power first.", "DEVICE_OFFLINE");
        return networkAction(session, op, hostel, "device_restarted", device.name, { device: macTail(device.mac), people: device.people });
      }),
    ),

  "POST /api/operations/hostels/:id/devices/:mac/locate": ({ req, session, params, body }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, "devices", (hostel, net) => {
        const device = net.devices.find((d) => d.mac === params.mac);
        if (!device) return apiError(404, "We couldn't find that device.", "DEVICE_NOT_FOUND");
        return networkAction(session, op, hostel, body.on === false ? "device_locate_stopped" : "device_located", device.name);
      }),
    ),

  "GET /api/operations/hostels/:id/people": ({ req, session, params }) =>
    asOperator(req, session, (op) => withNetwork(op, session, params.id, "clients", (_h, net) => answer(200, { success: true, people: net.people }))),

  "GET /api/operations/hostels/:id/people/blocked": ({ req, session, params }) =>
    asOperator(req, session, (op) => withNetwork(op, session, params.id, "clients", (_h, net) => answer(200, { success: true, blocked: net.blocked }))),

  "POST /api/operations/hostels/:id/people/:mac/reconnect": ({ req, session, params, body }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, "clients", (hostel, net) => {
        if (body.confirm !== true) return apiError(400, "Confirm this first.", "CONFIRM_REQUIRED");
        const person = net.people.find((p) => p.mac === params.mac);
        if (!person) return apiError(404, "That device isn't on this hostel's network any more.", "CLIENT_NOT_FOUND");
        return networkAction(session, op, hostel, "client_reconnected", macTail(person.mac));
      }),
    ),

  "POST /api/operations/hostels/:id/people/:mac/block": ({ req, session, params, body }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, "clients", (hostel, net) => {
        if (body.confirm !== true) return apiError(400, "Confirm this first.", "CONFIRM_REQUIRED");
        const person = net.people.find((p) => p.mac === params.mac);
        if (!person) return apiError(404, "That device isn't on this hostel's network any more.", "CLIENT_NOT_FOUND");
        net.people = net.people.filter((p) => p !== person);
        net.blocked.unshift({ mac: person.mac, name: person.name, lastSeen: new Date().toISOString() });
        return networkAction(session, op, hostel, "client_blocked", macTail(person.mac));
      }),
    ),

  "POST /api/operations/hostels/:id/people/:mac/unblock": ({ req, session, params }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, "clients", (hostel, net) => {
        const person = net.blocked.find((p) => p.mac === params.mac);
        if (!person) return apiError(404, "That device isn't on this hostel's network any more.", "CLIENT_NOT_FOUND");
        net.blocked = net.blocked.filter((p) => p !== person);
        return networkAction(session, op, hostel, "client_unblocked", macTail(person.mac));
      }),
    ),

  "GET /api/operations/hostels/:id/network": ({ req, session, params }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, ["ssid", "wan"], (hostel, net) =>
        answer(200, {
          success: true,
          ...(hostel.actions.includes("ssid") ? { networks: net.networks } : {}),
          ...(hostel.actions.includes("wan") ? { internet: net.internet } : {}),
        }),
      ),
    ),

  "POST /api/operations/hostels/:id/networks/:ssid": ({ req, session, params, body }) =>
    asOperator(req, session, (op) =>
      withNetwork(op, session, params.id, "ssid", (hostel, net) => {
        if (typeof body.enabled !== "boolean") return apiError(400, "Say whether the network should be on or off.", "ENABLED_REQUIRED");
        if (!body.enabled && body.confirm !== true) return apiError(400, "Confirm this first.", "CONFIRM_REQUIRED");
        const network = net.networks.find((n) => n.id === params.ssid);
        if (!network) return apiError(404, "We couldn't find that Wi-Fi network.", "NETWORK_NOT_FOUND");
        network.enabled = body.enabled;
        return networkAction(session, op, hostel, body.enabled ? "network_turned_on" : "network_turned_off", network.name);
      }),
    ),

  // ── Operations: Admin › Operators (superadmin only) ─────────────────────
  "GET /api/admin/operators/network-actions": ({ req, session }) =>
    asSuperAdmin(req, () => {
      // Both of the stand-in's controllers can be reached: Unity on-site, Palm online.
      return answer(200, { success: true, controllers: OPS.controllers.map((c) => switchesJson(session, c)), notAvailable: 0 });
    }),

  "PATCH /api/admin/operators/network-actions/:id": ({ req, session, params, body }) =>
    asSuperAdmin(req, () => {
      const controller = OPS.controllers.find((c) => c.id === params.id);
      if (!controller) return apiError(404, "That controller no longer exists.", "CONTROLLER_NOT_FOUND");
      const wanted = Array.isArray(body.actions) ? body.actions : null;
      if (!wanted) return apiError(400, "Send the list of actions to turn on.", "ACTIONS_REQUIRED");
      const can = switchesJson(session, controller).supported;
      if (!wanted.every((a) => can.includes(a))) return apiError(400, "This controller can't take that action yet.", "ACTION_NOT_SUPPORTED");
      const before = session.ops.switches[controller.id] ?? [];
      const after = ["devices", "clients", "wan", "ssid"].filter((a) => wanted.includes(a));
      session.ops.switches[controller.id] = after;
      opsLog(session, { kind: "admin", actor: "admin:ifeoma", controllerId: controller.id, action: "network_actions_changed", target: controller.name, detail: { on: after, turnedOn: after.filter((a) => !before.includes(a)), turnedOff: before.filter((a) => !after.includes(a)) } });
      return answer(200, { success: true, controller: switchesJson(session, controller) });
    }),

  "GET /api/admin/operators": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const ops = session.ops.operators.map(adminOperatorJson);
      const down = Object.values(controllerStates(session)).filter((c) => c.state === "down").length;
      return answer(200, {
        success: true,
        operators: ops,
        kpis: {
          total: ops.length,
          active: ops.filter((o) => o.status === "active").length,
          invited: ops.filter((o) => o.status === "invited").length,
          inviteExpired: ops.filter((o) => o.status === "inviteExpired").length,
          suspended: ops.filter((o) => o.status === "suspended").length,
          controllersDown: down,
          outagesThisWeek: OPS.summary.week.outages + down,
          unreadReports: session.ops.reports.filter((r) => !r.readAt).length,
          actionsToday: session.ops.log.filter((e) => e.kind === "action").length,
          weekStartsAt: null,
        },
        controllers: opsControllers(),
      });
    }),

  "GET /api/admin/operators/:id": ({ req, session, params }) =>
    asSuperAdmin(req, () => {
      const op = operatorById(session, params.id);
      if (!op) return apiError(404, "That operator no longer exists.", "OPERATOR_NOT_FOUND");
      const recent = session.ops.log.filter((e) => e.operatorId === op.id).slice(0, 20);
      return answer(200, { success: true, operator: adminOperatorJson(op), recent, actionsLast30Days: recent.filter((e) => e.kind === "action").length });
    }),

  "POST /api/admin/operators/invite": ({ req, session, body }) =>
    asSuperAdmin(req, (admin) => {
      const email = String(body.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return apiError(400, "Enter a valid email address.", "EMAIL_INVALID");
      if (!Array.isArray(body.controllers) || body.controllers.length === 0) return apiError(400, "Choose at least one controller.", "CONTROLLERS_REQUIRED");
      if (session.ops.operators.some((op) => op.email === email)) return apiError(409, "Someone with that email is already an operator.", "EMAIL_TAKEN");
      const op = { id: ++session.ops.nextId, username: null, name: String(body.name || "").trim(), email, status: "invited", controllers: body.controllers, guideSeen: false, invitedAt: new Date().toISOString(), inviteExpiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString(), acceptedAt: null, lastSeenAt: null };
      session.ops.operators.push(op);
      adminChange(session, admin, op, "operator_invited");
      return answer(200, { success: true, emailSent: true, operator: adminOperatorJson(op) });
    }),

  "POST /api/admin/operators/:id/send-link": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) => {
      const op = operatorById(session, params.id);
      if (!op) return apiError(404, "That operator no longer exists.", "OPERATOR_NOT_FOUND");
      if (op.status === "suspended") return apiError(409, "Reactivate this operator first.", "OPERATOR_SUSPENDED");
      adminChange(session, admin, op, op.acceptedAt ? "sign_in_link_sent" : "invite_resent");
      return answer(200, { success: true, operator: adminOperatorJson(op) });
    }),

  "PATCH /api/admin/operators/:id": ({ req, session, params, body }) =>
    asSuperAdmin(req, (admin) => {
      const op = operatorById(session, params.id);
      if (!op) return apiError(404, "That operator no longer exists.", "OPERATOR_NOT_FOUND");
      if ("name" in body) op.name = String(body.name).trim();
      if ("email" in body) op.email = String(body.email).trim().toLowerCase();
      if ("controllers" in body) op.controllers = body.controllers;
      adminChange(session, admin, op, "operator_updated");
      return answer(200, { success: true, operator: adminOperatorJson(op) });
    }),

  "POST /api/admin/operators/:id/suspend": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) => {
      const op = operatorById(session, params.id);
      if (!op || !op.acceptedAt) return apiError(409, "Only an operator who has accepted their invitation can be paused or restored. Withdraw the invitation instead.", "NOT_ACCEPTED");
      op.status = "suspended";
      adminChange(session, admin, op, "operator_suspended");
      return answer(200, { success: true, operator: adminOperatorJson(op) });
    }),

  "POST /api/admin/operators/:id/reactivate": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) => {
      const op = operatorById(session, params.id);
      if (!op || !op.acceptedAt) return apiError(409, "Only an operator who has accepted their invitation can be paused or restored. Withdraw the invitation instead.", "NOT_ACCEPTED");
      op.status = "active";
      adminChange(session, admin, op, "operator_reactivated");
      return answer(200, { success: true, operator: adminOperatorJson(op) });
    }),

  "POST /api/admin/operators/:id/sign-out": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) => {
      const op = operatorById(session, params.id);
      if (!op) return apiError(404, "That operator no longer exists.", "OPERATOR_NOT_FOUND");
      adminChange(session, admin, op, "operator_signed_out");
      return answer(200, { success: true });
    }),

  "DELETE /api/admin/operators/:id/invite": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) => {
      const op = operatorById(session, params.id);
      if (!op || op.acceptedAt) return apiError(409, "This invitation has already been accepted. Pause the operator instead.", "ALREADY_ACCEPTED");
      session.ops.operators = session.ops.operators.filter((other) => other.id !== op.id);
      adminChange(session, admin, op, "invite_withdrawn");
      return answer(200, { success: true });
    }),

  "GET /api/admin/operators/reports/activity": ({ req, session, query }) =>
    asSuperAdmin(req, () => {
      const kinds = (query.get("kind") || "").split(",").filter(Boolean);
      const who = query.get("operatorId");
      const hostel = query.get("hostel");
      const names = Object.fromEntries(session.ops.operators.map((op) => [op.id, op.name || op.username || op.email]));
      const entries = session.ops.log
        .filter((e) => (!kinds.length || kinds.includes(e.kind)) && (!who || e.operatorId === Number(who)) && (!hostel || e.hostel === hostel))
        .map((e) => ({ ...e, operatorName: names[e.operatorId] ?? null }));
      return answer(200, { success: true, entries, nextBefore: null });
    }),

  "GET /api/admin/operators/reports/outages": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const states = controllerStates(session);
      const down = OPS.controllers.filter((c) => states[c.id].state === "down");
      const open = down.map((c, i) => ({ id: 90 + i, controllerId: c.id, controllerName: c.name, startedAt: states[c.id].since, endedAt: null, durationSeconds: null, detectedBy: "poll", lastError: "timed out" }));
      const periods = ["day", "week", "month", "year"].map((key) => ({ key, label: key, start: null, end: null }));
      const figures = (id) => Object.fromEntries(periods.map(({ key }) => {
        const mine = OPS.outages.filter((o) => o.controllerId === id);
        if (key === "day" || mine.length === 0) return [key, { ...OPS.summary.day }];
        const longest = Math.max(...mine.map((o) => o.durationSeconds));
        return [key, { outages: mine.length, downtimeSeconds: mine.reduce((sum, o) => sum + o.durationSeconds, 0), recovered: mine.length, averageRecoverySeconds: longest, longestRecoverySeconds: longest, uptimePercent: 99.9 }];
      }));
      return answer(200, {
        success: true,
        generatedAt: new Date().toISOString(),
        periods,
        overall: OPS.summary,
        downNow: down.length,
        controllers: OPS.controllers.map((c) => ({ id: c.id, name: c.name, ...states[c.id], periods: figures(c.id) })),
        outages: [...open, ...OPS.outages],
        nextBefore: null,
      });
    }),

  "GET /api/admin/operators/reports/self": ({ req, session, query }) =>
    asSuperAdmin(req, () => {
      const unreadOnly = query.get("unread") === "1";
      const reports = session.ops.reports.filter((r) => !unreadOnly || !r.readAt);
      return answer(200, { success: true, reports, unread: session.ops.reports.filter((r) => !r.readAt).length, nextBefore: null });
    }),

  "POST /api/admin/operators/reports/self/:id/read": ({ req, session, params }) =>
    asSuperAdmin(req, (admin) => {
      const report = session.ops.reports.find((r) => r.id === Number(params.id));
      if (!report) return apiError(404, "That report no longer exists.", "REPORT_NOT_FOUND");
      report.readAt = report.readAt ?? new Date().toISOString();
      report.readBy = report.readBy ?? `admin:${admin.username}`;
      return answer(200, { success: true });
    }),

  // ── Admin › Payment processor (superadmin only, read-only) ──────────────
  "GET /api/admin/payments/processor": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const fresh = session.scenario.payments === "fresh";
      const paid = fresh ? 0 : PAYMENTS.paidToday;
      return answer(200, {
        features: PAYMENTS.features,
        figures: {
          paidToday: paid,
          paidTodayByGateway: [{ gateway: "paystack", label: "Paystack", count: paid }],
          toCheck: fresh ? 0 : PAYMENTS.flags.length,
          lastEventAt: fresh ? null : secondsAgo(PAYMENTS.lastEventSecondsAgo),
        },
      });
    }),

  "GET /api/admin/payments/gateways": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const fresh = session.scenario.payments === "fresh";
      return answer(200, {
        gateways: PAYMENTS.gateways.map(({ lastPaymentSecondsAgo, lastEventSecondsAgo, ...gateway }) => ({
          ...gateway,
          checkedAt: secondsAgo(0),
          lastPaymentAt: fresh ? null : secondsAgo(lastPaymentSecondsAgo),
          lastEventAt: fresh ? null : secondsAgo(lastEventSecondsAgo),
        })),
      });
    }),

  "GET /api/admin/payments/history": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const changes = session.scenario.payments === "fresh" ? [] : PAYMENTS.changes;
      return answer(200, {
        changes: changes.map(({ secondsAgo: age, ...change }) => ({ ...change, at: secondsAgo(age) })),
        nextBeforeId: null,
      });
    }),

  "GET /api/admin/payments/reconciliation": ({ req, session }) =>
    asSuperAdmin(req, () => {
      const flags = session.scenario.payments === "fresh" ? [] : PAYMENTS.flags;
      return answer(200, { flags: flags.map(({ secondsAgo: age, ...flag }) => ({ ...flag, foundAt: secondsAgo(age) })) });
    }),
};

// ── Route helpers that need the tables above ────────────────────────────────

/** The code for this payment. The same payment reference always gets the same code (P4). */
function issueCode(session, body) {
  if (!session.claims[body.paymentRef]) {
    const plan = planByKey(planKeyOf(body.planId));
    session.claims[body.paymentRef] = {
      paymentRef: body.paymentRef,
      planId: body.planId,
      reservationId: body.reservationId ?? null,
      code: PLANS.codes[plan?.key] ?? "00000000",
    };
    const held = session.reservations[body.reservationId];
    if (held) held.claimed = true;
  }
  return session.claims[body.paymentRef].code;
}

function newOrder(session, body, amountKobo) {
  const pendingId = `ord_${String(++session.counter).padStart(4, "0")}`;
  session.orders[pendingId] = {
    pendingId,
    planId: body.planId,
    hostel: body.hostel,
    reservationId: body.reservationId ?? null,
    amountKobo,
    paid: false,
    landed: false,
    polls: 0,
  };
  return session.orders[pendingId];
}

function payOrder(session, order, plan) {
  session.walletBalanceKobo -= order.amountKobo;
  session.walletActivity = [
    { type: "wallet_spend", reference: `pending:${order.pendingId}`, changeKobo: -order.amountKobo, at: `${BLOG.today}T12:00:00Z`, metadata: { planName: plan.name } },
    ...session.walletActivity,
  ];
  order.paid = true;
  const held = session.reservations[order.reservationId];
  if (held) held.claimed = true;
}

/** bisi's sales at Unity Lodge: two last month and one this month, dated from
 * today so the month filter always has something on both sides. Midday UTC,
 * which is the same date in Lagos. */
function partnerSales() {
  const now = new Date();
  const day = (monthsBack, date) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, date, 12)).toISOString();
  const sale = (id, planName, purchasedAt, partnerShare) => ({
    id, planId: "plan_20gb", planName, planType: "device", hostel: "Unity Lodge",
    purchasedAt, price: 0, partnerShare,
  });
  return [
    sale("sale_this_month", "20GB · 30 days", day(0, 1), 1500),
    sale("sale_last_month_2", "10GB · 14 days", day(1, 20), 800),
    sale("sale_last_month_1", "20GB · 30 days", day(1, 10), 1200),
  ];
}

function adminSession(admin) {
  return {
    success: true,
    expiresAt: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    username: admin.username,
    isSuperAdmin: admin.isSuperAdmin,
    modulePermissions: admin.modulePermissions,
    hostels: admin.hostels,
    isPartner: admin.isPartner ?? false,
    partnerSplitPercent: admin.partnerSplitPercent ?? 0,
    partnerSplitMode: "whole",
    partnerHostelSplits: {},
  };
}

/** An ISO time this many seconds ago, for fixtures that hold ages. */
function secondsAgo(seconds) {
  return new Date(Date.now() - seconds * 1000).toISOString();
}

function asSuperAdmin(req, then) {
  const admin = signedInAdmin(req);
  if (!admin) return apiError(401, "Your session has expired. Please sign in again.");
  if (!admin.isSuperAdmin) return apiError(403, "This action requires super-admin access.", "super_admin_required");
  return then(admin);
}

function withPost(slug, then) {
  const post = BLOG.posts.find((p) => p.slug === slug);
  return post ? then(post) : apiError(404, "Post not found");
}

function postChanged() {
  return apiError(409, "This post changed while you had it open. Read it again before deciding.", "BLOG_POST_CHANGED");
}

// ── Matching a request to a route ───────────────────────────────────────────

const compiled = Object.entries(routes).map(([key, handler]) => {
  const [method, path] = key.split(" ");
  const names = [];
  const pattern = path.replace(/:[a-zA-Z]+/g, (name) => {
    names.push(name.slice(1));
    return "([^/]+)";
  });
  return { key, method, regex: new RegExp(`^${pattern}$`), names, handler };
});

function findRoute(method, pathname) {
  for (const route of compiled) {
    if (route.method !== method) continue;
    const match = pathname.match(route.regex);
    if (!match) continue;
    const params = Object.fromEntries(route.names.map((name, i) => [name, decodeURIComponent(match[i + 1])]));
    return { ...route, params };
  }
  return null;
}

// ── Control routes (called by the tests, never by the website) ──────────────

async function control(req, res, url) {
  const send = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  if (url.pathname === "/__health") return send(200, { ok: true });

  if (url.pathname === "/__state" && req.method === "GET") {
    const session = sessionOf(url.searchParams.get("session") || "server");
    return send(200, {
      scenario: session.scenario,
      reservations: Object.values(session.reservations),
      claims: Object.values(session.claims),
      orders: Object.values(session.orders),
      walletBalanceKobo: session.walletBalanceKobo,
      heldRoutes: session.held.map((h) => h.route),
      log: session.log,
    });
  }

  const body = await bodyOf(req);
  const id = body.session || "server";

  if (url.pathname === "/__scenario" && req.method === "POST") {
    const { session: _ignored, ...knobs } = body;
    const unknown = Object.keys(knobs).filter((knob) => !(knob in DEFAULT_SCENARIO));
    if (unknown.length) return send(400, { error: `Unknown scenario knob(s): ${unknown.join(", ")}` });
    // Anything a previous scenario left waiting is let go, so no browser
    // request hangs on a world that no longer exists.
    for (const waiting of sessions.get(id)?.held ?? []) waiting.resume();
    sessions.set(id, freshSession(knobs));
    return send(200, { scenario: sessions.get(id).scenario });
  }

  if (url.pathname === "/__release" && req.method === "POST") {
    const session = sessionOf(id);
    const going = session.held.filter((h) => !body.route || h.route === body.route);
    session.held = session.held.filter((h) => !going.includes(h));
    // The route stops being held, so the page's later calls go straight through.
    session.scenario.hold = body.route ? session.scenario.hold.filter((r) => r !== body.route) : [];
    for (const waiting of going) waiting.resume();
    return send(200, { released: going.length });
  }

  if (url.pathname === "/__transfer-landed" && req.method === "POST") {
    const session = sessionOf(id);
    const waiting = Object.values(session.orders).filter((order) => !order.paid);
    for (const order of waiting) order.landed = true;
    return send(200, { landed: waiting.length });
  }

  return send(404, { error: "Unknown control route" });
}

// ── The server ──────────────────────────────────────────────────────────────

function corsHeaders(req) {
  // Cookies cross from the site to the API, so the origin has to be named
  // exactly (never "*") and credentials allowed.
  if (req.headers.origin !== SITE_ORIGIN) return {};
  return {
    "Access-Control-Allow-Origin": SITE_ORIGIN,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type, X-Lodge-Client",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname.startsWith("/__")) return control(req, res, url);

  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    return res.end();
  }

  const sessionId = cookiesOf(req).e2e_session || "server";
  const session = sessionOf(sessionId);
  const body = req.method === "GET" ? {} : await bodyOf(req);
  const route = findRoute(req.method, url.pathname);
  const routeKey = route ? route.key : `${req.method} ${url.pathname}`;

  session.log.push({ method: req.method, path: url.pathname, query: url.search, body, client: req.headers["x-lodge-client"] ?? null });
  if (session.log.length > 500) session.log.shift();

  // Held: the answer waits until the test says go (to look at loading states).
  if (session.scenario.hold.includes(routeKey)) {
    await new Promise((resume) => session.held.push({ route: routeKey, resume }));
  }

  // Broken on purpose: an error status, or the connection cut.
  const broken = session.scenario.fail.find((f) => f.route === routeKey);
  if (broken) {
    const seen = (session.failCounts[routeKey] = (session.failCounts[routeKey] ?? 0) + 1);
    if (broken.times === undefined || seen <= broken.times) {
      if (broken.drop) return req.socket.destroy();
      res.writeHead(broken.status ?? 500, { "Content-Type": "application/json", ...cors });
      return res.end(JSON.stringify({ error: "Something went wrong on our side. Please try again." }));
    }
  }

  let result;
  if (!route) {
    // A route the website calls that this stand-in doesn't know: say so
    // loudly, so a new API call gets a fixture instead of a silent 404.
    console.warn(`[mock-api] no route for ${routeKey}`);
    result = apiError(404, "Not found");
  } else {
    try {
      result = route.handler({ req, session, query: url.searchParams, body, params: route.params });
    } catch (error) {
      console.error(`[mock-api] ${routeKey} threw`, error);
      result = apiError(500, "The stand-in API broke on this route.");
    }
  }

  res.writeHead(result.status, {
    "Content-Type": result.contentType ?? "application/json",
    "Cache-Control": "no-store",
    ...(result.cookies.length ? { "Set-Cookie": result.cookies } : {}),
    ...cors,
  });
  // Everything is JSON except a blog cover, which is the SVG itself.
  res.end(result.contentType ? result.body : JSON.stringify(result.body));
});

// No host given: listens on IPv4 and IPv6, since "localhost" can mean either
// to the browser and to the Next server.
server.listen(PORT, () => {
  console.log(`[mock-api] listening on http://localhost:${PORT} (site origin ${SITE_ORIGIN})`);
});
