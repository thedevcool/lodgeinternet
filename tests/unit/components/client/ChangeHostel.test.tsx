/**
 * Guards components/client/ChangeHostel.tsx: the one change of hostel a
 * customer may make on their own, before their first purchase.
 *
 * The move is the customer's only one, so it must never be sent by accident:
 * nothing goes to the backend until a hostel is chosen and the button
 * pressed, and their own hostel is not offered. When the backend refuses,
 * its reason is shown and the page is not told the account moved.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ChangeHostel from "@/components/client/ChangeHostel";
import { apiFetch } from "@/lib/apiClient";
import { profileChanged } from "@/components/client/CustomerProvider";

vi.mock("@/lib/apiClient", () => ({ apiFetch: vi.fn() }));
vi.mock("@/components/client/CustomerProvider", () => ({ profileChanged: vi.fn() }));
vi.mock("@/lib/useHostelDirectory", () => ({
  useHostelDirectory: () => ({
    data: {
      hostels: [
        { id: "h1", name: "Palm Court" },
        { id: "h2", name: "Unity Lodge" },
        { id: "h3", name: "Cedar House" },
      ],
    },
  }),
}));

function answer(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

async function openSheet(onChanged = vi.fn()) {
  const user = userEvent.setup();
  render(<ChangeHostel userId="cus_tunde" currentHostel="Palm Court" onChanged={onChanged} />);
  await user.click(screen.getByRole("button", { name: /Change hostel/ }));
  return { user, onChanged, sheet: await screen.findByRole("dialog", { name: "Change your hostel" }) };
}

beforeEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(profileChanged).mockReset();
});

describe("changing hostel from the Account page", () => {
  it("offers the other hostels, not their own, and says it can be done once", async () => {
    const { sheet } = await openSheet();

    expect(within(sheet).getByText("Unity Lodge")).toBeInTheDocument();
    expect(within(sheet).getByText("Cedar House")).toBeInTheDocument();
    expect(within(sheet).queryByRole("button", { name: /Palm Court/ })).not.toBeInTheDocument();
    expect(sheet).toHaveTextContent("You can change your hostel once, and only before you buy your first plan.");
  });

  it("sends nothing until a hostel is chosen and the button pressed", async () => {
    const { user, sheet } = await openSheet();

    expect(within(sheet).getByRole("button", { name: "Choose a hostel" })).toBeDisabled();
    await user.click(within(sheet).getByRole("button", { name: /Unity Lodge/ }));

    expect(within(sheet).getByRole("button", { name: "Move to Unity Lodge" })).toBeEnabled();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it("moves the account, then tells the page and the rest of the site", async () => {
    vi.mocked(apiFetch).mockResolvedValue(answer(200, { success: true, hostelId: "Unity Lodge" }));
    const { user, sheet, onChanged } = await openSheet();

    await user.click(within(sheet).getByRole("button", { name: /Unity Lodge/ }));
    await user.click(within(sheet).getByRole("button", { name: "Move to Unity Lodge" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(vi.mocked(apiFetch).mock.calls).toEqual([
      ["/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: "cus_tunde", hostelId: "Unity Lodge" }),
      }],
    ]);
    expect(profileChanged).toHaveBeenCalledTimes(1);
  });

  it("shows the backend's reason when it refuses, and does not say the account moved", async () => {
    vi.mocked(apiFetch).mockResolvedValue(answer(403, {
      error: "Your account belongs to Palm Court, and you've already bought a plan there, so it can't move. Lodge support can help if it's wrong.",
      code: "HOSTEL_LOCKED",
    }));
    const { user, sheet, onChanged } = await openSheet();

    await user.click(within(sheet).getByRole("button", { name: /Unity Lodge/ }));
    await user.click(within(sheet).getByRole("button", { name: "Move to Unity Lodge" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("you've already bought a plan there");
    expect(onChanged).not.toHaveBeenCalled();
    expect(profileChanged).not.toHaveBeenCalled();
  });

  it("says so when the server can't be reached", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    const { user, sheet, onChanged } = await openSheet();

    await user.click(within(sheet).getByRole("button", { name: /Cedar House/ }));
    await user.click(within(sheet).getByRole("button", { name: "Move to Cedar House" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("We couldn't reach the server");
    expect(onChanged).not.toHaveBeenCalled();
  });
});
