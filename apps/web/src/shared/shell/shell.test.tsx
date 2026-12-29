// The shell's navigation, its profile menu and S55's offline notice.
import { ERROR_MESSAGES } from "@curio/contracts";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomNav, TopNav } from "./Nav";
import { OfflineNotice } from "./online";
import { ProfileMenu } from "./ProfileMenu";
import { ToastProvider } from "../ui/Toast";

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: vi.fn(),
}));

describe("the navigation", () => {
  it.each([
    ["/", "Discover"],
    ["/plans", "Plans"],
    ["/plans/upcoming", "Plans"],
    ["/profile", "Profile"],
  ])(
    "on %s, %s is the current page, in words as well as colour",
    (path, current) => {
      vi.mocked(usePathname).mockReturnValue(path);
      render(<BottomNav />);
      const nav = screen.getByRole("navigation", { name: "Main" });
      const links = within(nav).getAllByRole("link");
      expect(links.map((link) => link.textContent)).toEqual([
        "Discover",
        "Create",
        "Plans",
        "Profile",
      ]);
      expect(
        links
          .filter((link) => link.getAttribute("aria-current") === "page")
          .map((link) => link.textContent),
      ).toEqual([current]);
    },
  );

  it("on desktop, the bell is named for screen readers", () => {
    vi.mocked(usePathname).mockReturnValue("/");
    render(<TopNav />);
    expect(screen.getByRole("link", { name: "Notifications" })).toHaveAttribute(
      "href",
      "/notifications",
    );
  });
});

describe("the profile menu", () => {
  const openMenu = (signOut = vi.fn()) => {
    render(
      <ToastProvider>
        <ProfileMenu photo={null} name="Ana" signOut={signOut} />
      </ToastProvider>,
    );
    const toggle = screen.getByRole("button", { name: "Ana" });
    fireEvent.click(toggle);
    return toggle;
  };
  const signOutButton = () => screen.getByRole("button", { name: "Sign out" });

  it("WEB-UI-30 closes on Escape, giving the focus back to the button that opened it", () => {
    const toggle = openMenu();
    signOutButton().focus();
    fireEvent.keyDown(signOutButton(), { key: "Escape" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveFocus();
  });

  it("WEB-UI-30 closes on a press elsewhere, but not on one inside it", () => {
    const toggle = openMenu();
    fireEvent.pointerDown(signOutButton());
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerDown(document.body);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("WEB-UI-30 closes on the way to the profile", () => {
    const toggle = openMenu();
    fireEvent.click(screen.getByRole("link", { name: "Your profile" }));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("WEB-UI-28 a sign-out that fails says so, even once the menu is closed", async () => {
    let drop: (error: Error) => void = () => {};
    openMenu(
      vi.fn(() => new Promise<never>((_resolve, reject) => (drop = reject))),
    );
    act(() => void fireEvent.click(signOutButton()));
    fireEvent.pointerDown(document.body);
    await act(async () => drop(new TypeError("offline")));
    expect(screen.getByText(ERROR_MESSAGES.UNAVAILABLE)).toBeVisible();
  });
});

describe("S55 the offline notice", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("appears in a live region already on the page when the device goes offline, and goes when it's back", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const { container } = render(<OfflineNotice />);
    const region = container.querySelector("[aria-live='polite']")!;
    expect(region).toBeEmptyDOMElement();

    onLine.mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(region).toHaveTextContent(
      "You're offline. What's loaded stays readable. Joining, messages and changes need a connection.",
    );

    onLine.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(region).toBeEmptyDOMElement();
  });
});
