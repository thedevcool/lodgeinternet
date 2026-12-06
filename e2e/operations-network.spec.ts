/**
 * Operations' network actions in the console: Devices, People, and the Wi-Fi
 * networks and internet line, plus the superadmin's switches that turn them
 * on (/admin/operators/actions). Every page a test visits runs the shared
 * checks (no sideways scroll, 44 px tap targets, the accessibility scan).
 *
 * The `network` scenario turns all four switches on for Unity, the stand-in's
 * self-hosted controller (tunde's two hostels). Palm (aisha's hostel) is an
 * online (cloud) controller: it can only ever have Devices and People, and
 * starts with none. The data is e2e/fixtures/operations.json
 * `network`. The rules tested here: nothing shows while a switch is off;
 * everything that cuts people off asks first and names what it will do; and
 * the Wi-Fi password still can't be changed.
 */
import { checkPage } from "./support/checks";
import { expect, test } from "./support/test";

const BLOCK_A = "50-91-E3-0A-11-A1";

test("with every switch off, nothing about the network shows", async ({ page, api }) => {
  await api.signInOperator("tunde");
  await page.goto("/operations");
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  await expect(tabs.getByRole("link")).toHaveText(["Home", "Codes", "More"]);

  // No overview on Home either: the plain hostel cards stay.
  await expect(page.getByRole("heading", { name: "Your hostels" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Overview" })).toHaveCount(0);

  await page.goto("/operations/devices");
  await expect(page.getByText("Nothing to show")).toBeVisible();
  await page.goto("/operations/wifi");
  await expect(page.getByRole("heading", { level: 1, name: "Wi-Fi password" })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);
});

test("Home's overview: one ring for the controller, a small ring per access point, and taps open the device", async ({ page, api }) => {
  await api.scenario({ network: "on" });
  await api.signInOperator("tunde");
  await page.goto("/operations");

  // Tunde's two hostels share the Unity controller: one card, and no plain hostel cards.
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const card = page.getByRole("article", { name: "Unity Lodge · Harmony House" });
  await expect(card.getByRole("button", { name: /^Devices online at Unity Lodge · Harmony House: 5 of 6 1 offline/ })).toBeVisible();
  await expect(card.getByText("3 of 4", { exact: true })).toBeVisible();
  await expect(card.getByText("53", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Your (other )?hostels/ })).toHaveCount(0);
  // Offline first, then busiest first.
  await expect(card.getByRole("listitem")).toHaveText([/Offline: Block C/, /21 people on Block A/, /18 people on Block B/, /14 people on Gatehouse/]);
  await checkPage(page);

  await card.getByRole("button", { name: "21 people on Block A" }).click();
  await expect(page).toHaveURL(/\/operations\/devices$/);
  await expect(page.getByRole("dialog", { name: "Block A" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/operations");
  await page.getByRole("button", { name: /Block C access point.*Offline for 18 min/ }).click();
  await expect(page.getByRole("dialog", { name: "Block C" })).toBeVisible();
});

test("Home's overview of a 51-device controller stays short: 3 offline lines, 8 small rings, then see all", async ({ page, api }) => {
  await api.scenario({ network: "big" });
  await api.signInOperator("tunde");
  await page.goto("/operations");

  const card = page.getByRole("article", { name: "Unity Lodge · Harmony House" });
  await expect(card.getByRole("button", { name: /^Devices online at Unity Lodge · Harmony House: 45 of 51 6 offline/ })).toBeVisible();
  await expect(card.getByRole("button", { name: /access point.*Offline for/ })).toHaveCount(3);
  await expect(card.getByRole("listitem")).toHaveCount(8);
  await expect(card.getByText("8 of 49 access points · people on each")).toBeVisible();
  await checkPage(page);

  await card.getByRole("button", { name: /3 more offline/ }).click();
  await expect(page).toHaveURL(/\/operations\/devices$/);
  await page.goto("/operations");
  await page.getByRole("button", { name: "All 51 devices" }).click();
  await expect(page).toHaveURL(/\/operations\/devices$/);
});

test("Home's overview never shows old numbers for a controller that is down", async ({ page, api }) => {
  await api.scenario({ network: "on", controllers: "one-down" });
  await api.signInOperator("tunde");
  await page.goto("/operations");

  const card = page.getByRole("article", { name: "Unity Lodge · Harmony House" });
  await expect(card.getByText("Down for 12 min")).toBeVisible();
  await expect(card.getByText("Can't reach")).toBeVisible();
  await expect(card.getByRole("listitem")).toHaveCount(0);
  await checkPage(page);
});

test("Devices: offline ones first, finding one blinks its light, and a restart asks first", async ({ page, api }) => {
  await api.scenario({ network: "on" });
  await api.signInOperator("tunde");
  await page.goto("/operations");
  await expect(page.getByRole("navigation", { name: "Tabs" }).getByRole("link")).toHaveText(["Home", "Devices", "People", "Codes", "More"]);
  await page.getByRole("navigation", { name: "Tabs" }).getByRole("link", { name: "Devices" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Devices" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Offline" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Block C.*Offline for 18 min/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Access points · 3 online" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Block A.*21 people/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Router and switches" })).toBeVisible();
  await checkPage(page);

  // An offline device can't be reached, so there's no Restart to fail.
  await page.getByRole("button", { name: /Block C/ }).click();
  const offline = page.getByRole("dialog", { name: "Block C" });
  await expect(offline.getByText("it can't be restarted from here")).toBeVisible();
  await expect(offline.getByRole("button", { name: /Restart/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(offline).toBeHidden();

  await page.getByRole("button", { name: /Block A/ }).click();
  const sheet = page.getByRole("dialog", { name: "Block A" });
  await expect(sheet.getByText("People on it")).toBeVisible();
  await sheet.getByRole("button", { name: "Find it (blink its light)" }).click();
  await expect(sheet.getByRole("button", { name: "Stop the light" })).toBeVisible();
  await checkPage(page);
  await sheet.getByRole("button", { name: "Stop the light" }).click();

  await sheet.getByRole("button", { name: "Restart Block A…" }).click();
  const confirm = page.getByRole("dialog", { name: "Restart Block A?" });
  await expect(confirm).toContainText("The 21 people on it will lose Wi-Fi for about 2 minutes");
  await expect(confirm).toContainText("try reconnecting just their device from People");
  await checkPage(page);
  await confirm.getByRole("button", { name: "Restart Block A" }).click();
  await expect(page.getByText("Restarting Block A. Give it two minutes.")).toBeVisible();

  const calls = (await api.state()).log.filter((r) => r.path.includes(`/devices/${BLOCK_A}/`));
  expect(calls.map((r) => [r.path.split("/").pop(), r.body])).toEqual([
    ["locate", { on: true }],
    ["locate", { on: false }],
    ["restart", { confirm: true }],
  ]);
});

test("People: find a phone, reconnect it, block it, and unblock another", async ({ page, api }) => {
  await api.scenario({ network: "on" });
  await api.signInOperator("tunde");
  await page.goto("/operations/people");

  await expect(page.getByRole("tab", { name: "Online now · 5" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Chidinma's iPhone.*Block A.*2\.1 GB/ })).toBeVisible();
  await checkPage(page);

  // The end of an address finds a device with no name.
  await page.getByRole("searchbox").fill("3fa2");
  await expect(page.getByRole("button", { name: /Unnamed device/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Galaxy A15/ })).toHaveCount(0);
  await page.getByRole("searchbox").fill("");

  await page.getByRole("button", { name: /Chidinma's iPhone/ }).click();
  const sheet = page.getByRole("dialog", { name: "Chidinma's iPhone" });
  await expect(sheet.getByText("Ask them to move closer before you reconnect.")).toBeVisible();
  await expect(sheet.getByText("··C4:19")).toBeVisible();
  await checkPage(page);

  await sheet.getByRole("button", { name: "Reconnect this device" }).click();
  await page.getByRole("dialog", { name: "Reconnect Chidinma's iPhone?" }).getByRole("button", { name: "Reconnect" }).click();
  await expect(page.getByText("Reconnecting. It should be back in a few seconds.")).toBeVisible();

  await page.getByRole("button", { name: /Chidinma's iPhone/ }).click();
  await page.getByRole("dialog", { name: "Chidinma's iPhone" }).getByRole("button", { name: "Block this device…" }).click();
  const block = page.getByRole("dialog", { name: "Block Chidinma's iPhone?" });
  await expect(block).toContainText("can't join again until someone unblocks it");
  await checkPage(page);
  await block.getByRole("button", { name: "Block Chidinma's iPhone" }).click();
  await expect(page.getByRole("tab", { name: "Online now · 4" })).toBeVisible();

  await page.getByRole("tab", { name: "Blocked · 2" }).click();
  await expect(page.getByRole("button", { name: /Chidinma's iPhone/ })).toBeVisible();
  await checkPage(page);
  await page.getByRole("button", { name: /Old Infinix/ }).click();
  await page.getByRole("dialog", { name: "Unblock Old Infinix?" }).getByRole("button", { name: "Unblock" }).click();
  await expect(page.getByRole("tab", { name: "Blocked · 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Old Infinix/ })).toHaveCount(0);

  const writes = (await api.state()).log.filter((r) => r.method === "POST" && r.path.includes("/people/"));
  expect(writes.map((r) => [r.path.split("/").pop(), r.body])).toEqual([
    ["reconnect", { confirm: true }],
    ["block", { confirm: true }],
    ["unblock", {}],
  ]);
});

test("Wi-Fi and internet: turning a network off asks first, on doesn't, and the password still can't be changed", async ({ page, api }) => {
  await api.scenario({ network: "on" });
  await api.signInOperator("tunde");
  await page.goto("/operations/wifi");

  await expect(page.getByRole("heading", { level: 1, name: "Wi-Fi and internet" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Lodge-Unity is on" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Unity-Staff is off" })).toBeVisible();
  await expect(page.getByText("Connected")).toBeVisible();
  await expect(page.getByText("38 Mbps down · 9 up")).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await checkPage(page);

  await page.getByRole("switch", { name: "Lodge-Unity is on" }).click();
  const confirm = page.getByRole("dialog", { name: "Turn off Lodge-Unity?" });
  await expect(confirm).toContainText("Everyone on Lodge-Unity at Unity Lodge loses Wi-Fi until it's turned back on.");
  await checkPage(page);
  await confirm.getByRole("button", { name: "Turn off Lodge-Unity" }).click();
  await expect(page.getByRole("switch", { name: "Lodge-Unity is off" })).toBeVisible();

  await page.getByRole("switch", { name: "Unity-Staff is off" }).click();
  await expect(page.getByRole("switch", { name: "Unity-Staff is on" })).toBeVisible();

  const switches = (await api.state()).log.filter((r) => r.path.includes("/networks/"));
  expect(switches.map((r) => r.body)).toEqual([{ enabled: false, confirm: true }, { enabled: true }]);
});

test("a hostel whose controller has no switches on shows none of it", async ({ page, api }) => {
  // Palm's switches are all off.
  await api.scenario({ network: "on" });
  await api.signInOperator("aisha");
  await page.goto("/operations/more");
  // aisha hasn't seen the welcome tour yet: put it away first.
  await expect(page.getByRole("dialog", { name: "Welcome to Lodge Operations" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("navigation", { name: "Tabs" }).getByRole("link")).toHaveText(["Home", "Codes", "More"]);
  await expect(page.getByRole("link", { name: "Wi-Fi password" })).toBeVisible();
});

test("the superadmin turns a switch on for one controller, and the operator sees it", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/operators");
  await page.getByRole("link", { name: /Network actions/ }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Network actions" })).toBeVisible();
  await expect(page.getByText("Unity Lodge · Harmony House")).toBeVisible();
  for (const name of ["Devices", "People", "Internet line", "Wi-Fi networks"]) {
    await expect(page.getByRole("switch", { name: `${name} for Unity` })).toHaveAttribute("aria-checked", "false");
  }
  // Palm is online (Omada Cloud): Devices and People only.
  await expect(page.getByRole("switch", { name: /for Palm$/ })).toHaveCount(2);
  await expect(page.getByRole("switch", { name: "People for Palm" })).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Not available on online controllers yet: Internet line and Wi-Fi networks.")).toBeVisible();
  await checkPage(page);

  await page.getByRole("switch", { name: "Devices for Unity" }).click();
  await expect(page.getByRole("switch", { name: "Devices for Unity" })).toHaveAttribute("aria-checked", "true");
  const patch = (await api.state()).log.find((r) => r.method === "PATCH" && r.path.endsWith("/network-actions/ctl_unity"));
  expect(patch?.body).toEqual({ actions: ["devices"] });

  await api.signInOperator("tunde");
  await page.goto("/operations");
  await expect(page.getByRole("navigation", { name: "Tabs" }).getByRole("link")).toHaveText(["Home", "Devices", "Codes", "More"]);
});
