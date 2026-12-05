/**
 * The operators' console (/operations): accepting an invitation, signing in,
 * Home, search, Codes, the Wi-Fi password, reports, the guide and signing
 * out. Every page a test visits runs the shared checks (no sideways scroll,
 * 44 px tap targets, the accessibility scan), at 360 and 390 px, light and dark.
 *
 * Fixture operators, links, codes and passwords: e2e/fixtures/operations.json.
 * tunde looks after Unity Lodge and Harmony House and has seen the tour;
 * aisha looks after Palm Court only and hasn't. The two rules that matter
 * most are tested here directly: an unused code is never shown (search
 * doesn't guess at codes, the lookup answers in-use codes only), and the
 * Wi-Fi password can be seen but not changed.
 */
import operations from "./fixtures/operations.json";
import { checkPage } from "./support/checks";
import { alertOn } from "./support/locators";
import { expect, test } from "./support/test";

const PASSWORD = operations.password;
const IN_USE = "48151623";
const FINISHED = "99887766";

test("an invited operator chooses a username and password, gets the tour once, and the link works only once", async ({ page }) => {
  await page.goto("/operations/accept?token=invite-emeka-1");
  await expect(page.getByRole("heading", { level: 1, name: "Welcome, Emeka" })).toBeVisible();
  await expect(page.getByText("You've been added to look after Harmony House.")).toBeVisible();
  await checkPage(page);

  await page.getByLabel("Username").fill("emeka");
  await page.getByLabel("Password", { exact: true }).fill("a-good-password");
  await page.getByLabel("Type the password again").fill("a-different-one");
  await expect(page.getByText("The two passwords don't match.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create my sign-in" })).toBeDisabled();

  await page.getByLabel("Type the password again").fill("a-good-password");
  await page.getByRole("button", { name: "Create my sign-in" }).click();
  await expect(page).toHaveURL("/operations");

  // First sign-in: the tour. Restarting isn't live, so its card isn't in it.
  const tour = page.getByRole("dialog", { name: "Welcome to Lodge Operations" });
  await expect(tour).toBeVisible();
  await expect(tour.getByText("1 of 4")).toBeVisible();
  await expect(tour.getByText("Everything for Harmony House lives here. The bar at the bottom has 3 places: Home, Codes and More.")).toBeVisible();
  await checkPage(page);
  for (let i = 0; i < 3; i++) await tour.getByRole("button", { name: "Next" }).click();
  await tour.getByRole("button", { name: "Got it, let's go" }).click();
  await expect(tour).toBeHidden();

  // Seen is kept by the backend, so it doesn't come back.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Hi, Emeka" })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole("dialog", { name: "Welcome to Lodge Operations" })).toHaveCount(0);

  await page.goto("/operations/accept?token=invite-emeka-1");
  await expect(page.getByRole("heading", { level: 1, name: "This link won't work" })).toBeVisible();
  await expect(page.getByText(/already been used, or a newer one was sent/)).toBeVisible();
});

test("an expired link says so and offers sign-in", async ({ page }) => {
  await page.goto("/operations/accept?token=expired-link-1");
  await expect(page.getByText("This link has expired. Ask the person who added you to send a new one.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to sign in" })).toHaveAttribute("href", "/operations/login");
  await checkPage(page);
});

test("a new sign-in link keeps the username and only asks for a password", async ({ page }) => {
  await page.goto("/operations/accept?token=new-link-tunde-1");
  await expect(page.getByRole("heading", { level: 1, name: "Choose a new password" })).toBeVisible();
  await expect(page.getByText("You'll keep your username, tunde.")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveCount(0);
  await page.getByLabel("Password", { exact: true }).fill("brand-new-pass");
  await page.getByLabel("Type the password again").fill("brand-new-pass");
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hi, Tunde" })).toBeVisible();
});

test("signing in: the console sends you to sign in, a wrong password is refused, the right one opens Home", async ({ page }) => {
  await page.goto("/operations");
  await expect(page).toHaveURL("/operations/login");
  await expect(page.getByRole("heading", { level: 1, name: "Lodge Operations" })).toBeVisible();
  await checkPage(page);

  await page.getByLabel("Username").fill("tunde");
  await page.getByLabel("Password", { exact: true }).fill("not-it");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(alertOn(page)).toHaveText("That username and password don't match.");

  // A paused operator is told so, not just refused.
  await page.getByLabel("Username").fill("kemi");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(alertOn(page)).toHaveText("This account has been paused. Speak to the person who added you.");

  await page.getByLabel("Username").fill("tunde");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/operations");
  await expect(page.getByRole("heading", { level: 1, name: "Hi, Tunde" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Both hostels are online" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Unity Lodge" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Harmony House" })).toBeVisible();
  await checkPage(page);
});

test("Home says plainly when a controller is down, and where to start", async ({ page, api }) => {
  await api.scenario({ controllers: "one-down" });
  await api.signInOperator("tunde");
  await page.goto("/operations");

  // Both of tunde's hostels hang off the controller that is down.
  const down = alertOn(page);
  await expect(down).toContainText("2 hostels are down");
  await expect(down).toContainText("The owner has been told.");
  await expect(page.getByText("Down since").first()).toBeVisible();
  await checkPage(page);

  await down.getByRole("link", { name: /What to check, step by step/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The whole hostel says there's no Wi-Fi" })).toBeVisible();
});

test("Home waits calmly when no check has run yet, and recovers from a failed load", async ({ page, api }) => {
  await api.scenario({ controllers: "unchecked", fail: [{ route: "GET /api/operations/dashboard", status: 500, times: 1 }] });
  await api.signInOperator("tunde");
  await page.goto("/operations");
  await expect(page.getByText("Couldn't load your hostels")).toBeVisible();
  await checkPage(page);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("We haven't heard from your hostels yet. They're checked every minute.")).toBeVisible();
  await expect(page.getByText("Not checked yet").first()).toBeVisible();
});

test("search never guesses at codes: a whole code offers one lookup, and only in-use codes answer", async ({ page, api }) => {
  await api.signInOperator("tunde");
  await page.goto("/operations");

  const search = page.getByRole("searchbox", { name: "Search hostels, codes, help…" });
  await search.fill("password");
  await expect(page.getByRole("link", { name: /Wi-Fi password/ })).toBeVisible();

  await search.fill("4815 1623");
  await expect(page.getByRole("button", { name: /Look up this code/ })).toBeVisible();
  await expect(page.getByText("Search never guesses at codes.", { exact: false })).toBeVisible();
  await checkPage(page);
  await page.getByRole("button", { name: /Look up this code/ }).click();

  // The code travels to Codes without going into the address.
  await expect(page).toHaveURL("/operations/codes");
  const answer = page.getByRole("region", { name: "What this code has left" });
  await expect(answer).toContainText("****1623");
  await expect(answer).toContainText("In use");
  await expect(answer).toContainText("7.6 GB left");
  await expect(answer).toContainText("19 days left");
  await checkPage(page);

  // Unused, unknown or another hostel's: the same flat answer, nothing more.
  await page.getByPlaceholder("The customer's code").fill("12345678");
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("heading", { name: "This code doesn't exist" })).toBeVisible();
  await expect(page.getByText("12345678")).toHaveCount(0);
  await checkPage(page);

  await page.getByPlaceholder("The customer's code").fill(FINISHED);
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByRole("region", { name: "What this code has left" })).toContainText("Finished");

  const lookups = (await api.state()).log.filter((r) => r.path === "/api/operations/codes/lookup");
  expect(lookups.map((r) => r.body.code)).toEqual([IN_USE, "12345678", FINISHED]);
  expect(lookups.every((r) => r.client === "operations")).toBe(true);
});

test("the Wi-Fi password is hidden until asked for, can't be changed, and switches with the hostel", async ({ page, api }) => {
  await api.signInOperator("tunde");
  await page.goto("/operations/wifi");
  await expect(page.getByRole("heading", { level: 1, name: "Wi-Fi password" })).toBeVisible();
  await expect(page.getByText("••••••••••")).toBeVisible();
  // View only: there is nothing to type a password into.
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await checkPage(page);

  await page.getByRole("button", { name: "Show", exact: true }).click();
  await expect(page.getByText("unity-wifi-2026")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy the Wi-Fi password" })).toBeVisible();
  await checkPage(page);

  await page.getByRole("button", { name: "Showing Unity Lodge. Change hostel" }).click();
  await page.getByRole("dialog", { name: "Show" }).getByRole("button", { name: "Harmony House" }).click();
  await expect(page.getByText("••••••••••")).toBeVisible();
  await expect(page.getByText("unity-wifi-2026")).toHaveCount(0);

  const reveals = (await api.state()).log.filter((r) => r.path.endsWith("/wifi-password"));
  expect(reveals).toHaveLength(1);
});

test("a report needs a title and details, and shows as sent and not read yet", async ({ page, api }) => {
  // aisha hasn't written one yet.
  await api.signInOperator("aisha");
  await page.goto("/operations/reports");
  // Her first sign-in, so the welcome tour opens over the page first.
  await expect(page.getByRole("dialog", { name: "Welcome to Lodge Operations" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Nothing sent yet")).toBeVisible();
  // One hostel: nothing to choose.
  await expect(page.getByLabel("Hostel")).toHaveCount(0);
  await checkPage(page);

  // tunde has two from before, one the owner has read.
  await api.signInOperator("tunde");
  await page.goto("/operations/reports");
  await expect(page.getByRole("listitem").filter({ hasText: "Line slow after rain" })).toContainText("Read");
  await expect(page.getByRole("listitem").filter({ hasText: "Block C access point keeps going off" })).toContainText("Not read yet");
  await checkPage(page);

  const send = page.getByRole("button", { name: "Send to the owner" });
  await expect(send).toBeDisabled();
  await page.getByLabel("Hostel").selectOption({ label: "Harmony House" });
  await page.getByLabel("What happened, in a few words").fill("Corridor access point off again");
  await page.getByLabel("The details").fill("Off since 7pm. The socket feels loose.");
  await send.click();

  const sent = page.getByRole("listitem").filter({ hasText: "Corridor access point off again" });
  await expect(sent).toContainText("Not read yet");
  await expect(sent).toContainText("Harmony House");
  await expect(page.getByLabel("What happened, in a few words")).toHaveValue("");
  await checkPage(page);
});

test("the guide lists only what makes sense today, and an article reads in steps", async ({ page, api }) => {
  await api.signInOperator("tunde");
  await page.goto("/operations/guide");
  await expect(page.getByRole("link", { name: "The whole hostel says there's no Wi-Fi" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Writing a report the owner can act on" })).toBeVisible();
  // Restarting isn't live, so neither are the articles about it.
  await expect(page.getByRole("link", { name: "Restart, or wait?" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "An access point shows offline" })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link")).toHaveCount(4);
  await checkPage(page);

  await page.getByRole("link", { name: "The whole hostel says there's no Wi-Fi" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await expect(page.getByText("Look at Home first.")).toBeVisible();
  await expect(page.getByText("Check Devices.")).toHaveCount(0);
  await checkPage(page);
});

test("an operator with one hostel gets no hostel switcher, and sees the tour on first sign-in", async ({ page, api }) => {
  await api.signInOperator("aisha");
  await page.goto("/operations");
  await expect(page.getByRole("dialog", { name: "Welcome to Lodge Operations" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Next" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Palm Court is online" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Change hostel/ })).toHaveCount(0);
  await checkPage(page);
});

test("More: signing out ends the session, and the console goes back to sign-in", async ({ page, api }) => {
  await api.signInOperator("tunde");
  await page.goto("/operations/more");
  await expect(page.getByText("tunde · Unity Lodge, Harmony House")).toBeVisible();
  await checkPage(page);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/operations/login");
  await page.goto("/operations/codes");
  await expect(page).toHaveURL("/operations/login");
});
