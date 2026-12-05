/**
 * Every word of the operators' guide: the first-sign-in tour and the guide
 * articles under More › Guide. Kept in this one file so the wording can be
 * changed without touching any screen (the owner reviewed it on the design
 * page, 2026-12-05).
 *
 * How it's written: the way a senior colleague would explain it on site.
 * Short sentences, the words people use at the hostel, what to do next. No
 * buzzwords and no system words.
 *
 * Some steps only make sense where a network action is live (restarting an
 * access point, the internet line, people online). Those carry `needs`, and
 * are left out until the backend says a hostel can do it, so the guide never
 * sends anyone to a screen that isn't there (P7). The capability names are
 * the ones the dashboard's `actions` list uses.
 */

export type Capability = "devices" | "clients" | "wan" | "ssid";

type Needs = { needs?: Capability };

export type TourCard = Needs & { key: string; title: string; body: string; icon: "home" | "alert" | "restart" | "code" | "report" };

export type GuideStep = Needs & { lead: string; text: string };

export type GuideArticle = Needs & {
  slug: string;
  title: string;
  intro: string;
  steps: GuideStep[];
  outro?: string;
};

/** "Ayoni", "Ayoni and Olanla", "Ayoni, Olanla and Sam Hostel". */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function allowed(item: Needs, live: readonly string[]): boolean {
  return !item.needs || live.includes(item.needs);
}

// ── First sign-in tour ───────────────────────────────────────────────────────

/** The tour, for this operator's hostels and the places their tab bar shows. */
export function tourCards(hostels: string[], places: string[], live: readonly string[]): TourCard[] {
  const cards: TourCard[] = [
    {
      key: "console",
      icon: "home",
      title: "This is your console",
      body:
        `Everything for ${listWords(hostels) || "your hostels"} lives here. The bar at the bottom has ` +
        `${places.length} places: ${listWords(places)}. Each one does one job.`,
    },
    {
      key: "home",
      icon: "alert",
      title: "Start at Home",
      body:
        "Home tells you what's wrong right now. Red means a hostel's controller is down, and the owner already " +
        "knows. If everything is green, there's nothing to chase.",
    },
    {
      key: "restart",
      icon: "restart",
      needs: "devices",
      title: "Restarting is a last step",
      body:
        "Restarting an access point drops everyone on it for about two minutes. If only one person has a problem, " +
        "help that person first.",
    },
    {
      key: "codes",
      icon: "code",
      title: "Codes, one at a time",
      body:
        "When a customer says their code isn't working, type it into Codes. You'll see how much data and time it " +
        "has left.",
    },
    {
      key: "reports",
      icon: "report",
      title: "Tell the owner what you see",
      body:
        "Use More, then My reports, to write down what happened. Everything you do here is recorded too, so nobody " +
        "has to remember who did what.",
    },
  ];
  return cards.filter((card) => allowed(card, live));
}

// ── Guide articles (More › Guide) ────────────────────────────────────────────

const ARTICLES: GuideArticle[] = [
  {
    slug: "no-wifi-anywhere",
    title: "The whole hostel says there's no Wi-Fi",
    intro:
      "When everyone is off at once, it's almost never one phone. It's the internet line, the power, or the " +
      "controller. Work through it in this order.",
    steps: [
      {
        lead: "Look at Home first.",
        text:
          "If the hostel's card is red, the controller is down. The owner already knows, and it's being recorded. " +
          "You don't need to restart anything.",
      },
      {
        lead: "Check the internet line",
        needs: "wan",
        text:
          "under More › Wi-Fi and internet. If it says disconnected, the problem is outside the hostel. Check the " +
          "router has power, then write a report.",
      },
      {
        lead: "Check Devices.",
        needs: "devices",
        text: "If every access point shows offline, it's power or the switch. Go and look before you restart anything from here.",
      },
      {
        lead: "Look at the router and the switch.",
        text:
          "Their lights should be on. If the power went off, give everything five minutes after it comes back " +
          "before you decide something is broken.",
      },
    ],
    outro: 'Whatever you find, write it down in a report. Even "the line came back by itself at 9:20" helps the owner see a pattern.',
  },
  {
    slug: "one-person",
    title: "One person can't connect",
    intro: "If everyone else is fine, the network is fine. The problem is between that one phone and the Wi-Fi.",
    steps: [
      {
        lead: "Ask them to forget the network and join again.",
        text: "Then open the browser. The sign-in page should come up by itself. If it doesn't, ask them to open any website.",
      },
      {
        lead: "Check their code in Codes.",
        text: "If it has no data or no days left, nothing on the network will fix it. They need a new plan.",
      },
      {
        lead: "Find their phone in People and reconnect it.",
        needs: "clients",
        text: "If the signal shows weak, ask them to move closer to the access point first.",
      },
      {
        lead: "Still stuck?",
        text: "Write a report with the time, the hostel and the name of their phone, so the owner can look it up.",
      },
    ],
  },
  {
    slug: "code-not-working",
    title: "A customer says their code isn't working",
    intro: "Most of the time the code is fine and something else is wrong. Codes will tell you which.",
    steps: [
      {
        lead: "Type it into Codes exactly as they have it.",
        text: "Check the letters with them. O and 0, I and 1 are easy to mix up.",
      },
      {
        lead: "In use, with data and time left?",
        text: 'Then the code is fine. Help them get connected: see "One person can\'t connect".',
      },
      {
        lead: "Finished or out of days?",
        text: "The code has done its job. They can buy a new plan on the website or through the WhatsApp bot.",
      },
      {
        lead: "Says it doesn't exist?",
        text: "Check the letters with them once more. If it still says that, write a report with the code and the owner will check it.",
      },
    ],
  },
  {
    slug: "access-point-offline",
    title: "An access point shows offline",
    needs: "devices",
    intro: "One access point down means one part of the hostel has weak or no Wi-Fi. Everywhere else carries on.",
    steps: [
      { lead: "Check its power first.", text: "Most offline access points are a loose plug or a switched-off socket." },
      { lead: "Give it five minutes.", text: "After a power cut, access points come back one by one. Don't restart them all at once." },
      { lead: "Restart it from Devices", text: "if it has power and is still offline after five minutes." },
      { lead: "Write a report", text: "if it keeps going off. Say how many times and when. That's what tells the owner it needs replacing." },
    ],
  },
  {
    slug: "restart-or-wait",
    title: "Restart, or wait?",
    needs: "devices",
    intro: "A restart fixes a stuck device, but it also drops everyone on it. Use it when it's the only thing left.",
    steps: [
      { lead: "Wait", text: "if the controller is down, the internet line is down, or the power just came back. A restart won't help with any of those." },
      { lead: "Help one person", text: "if only one person is complaining. Reconnect their device from People." },
      { lead: "Restart", text: "when several people on the same access point can't connect, and it has power." },
      { lead: "Never restart during the evening rush", text: "unless nobody on it can connect anyway." },
    ],
  },
  {
    slug: "writing-a-report",
    title: "Writing a report the owner can act on",
    intro: "The owner reads every report. A good one saves a phone call.",
    steps: [
      { lead: "Say when it started", text: "and whether it's still happening." },
      { lead: "Say where.", text: "The hostel, and the block or floor if you know it." },
      { lead: "Say what you tried", text: "and what happened after each thing." },
      { lead: "Say what you think the cause is.", text: "You know the hostel. A guess like \"the socket feels loose\" is useful." },
      { lead: "One problem per report.", text: "Once you send a report it can't be changed. To add something, send another one." },
    ],
  },
];

/** The articles that make sense with the capabilities that are live, each with only its live steps. */
export function guideArticles(live: readonly string[]): GuideArticle[] {
  return ARTICLES.filter((article) => allowed(article, live)).map((article) => ({
    ...article,
    steps: article.steps.filter((step) => allowed(step, live)),
  }));
}

export function guideArticle(slug: string, live: readonly string[]): GuideArticle | null {
  return guideArticles(live).find((article) => article.slug === slug) ?? null;
}
