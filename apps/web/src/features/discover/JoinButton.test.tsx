// The one button that leads someone into an activity, in every state (WEB-UI-01), with Joined · Undo
// (WEB-UI-12) and S17. The actions are stand-ins; their own tests and the journeys cover them.
import {
  ACTIVITY_MESSAGES,
  ERROR_MESSAGES,
  VERIFICATION_MESSAGES,
  type ErrorCode,
} from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sunsetWalk } from "../../../test/activities";
import { refusal } from "../../../test/answers";
import { stubDialogs } from "../../../test/fake-browser";
import { NOW } from "../../../test/fake-supabase";
import { RedirectBoundary } from "../../../test/redirect-boundary";
import { ToastProvider } from "@/shared/ui/Toast";
import type { Standing } from "@/shared/ui/VerifyFirst";
import { joinActivity, leaveActivity } from "./actions";
import { JoinButton } from "./JoinButton";
// Loaded before the tests, so none of them waits for it.
import "./VerifyToJoin";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: vi.fn(),
}));
vi.mock("./actions", () => ({ joinActivity: vi.fn(), leaveActivity: vi.fn() }));

const PAGE = `/activities/${sunsetWalk.id}`;
const refresh = vi.fn();
const done = { ok: true, data: undefined } as const;

/** An activity whose button changes it, as Discover's does. */
function Activity({
  given,
  standing,
}: {
  given: Partial<typeof sunsetWalk>;
  standing: Standing;
}) {
  const [activity, setActivity] = useState({ ...sunsetWalk, ...given });
  return (
    <article tabIndex={-1} aria-label={activity.title}>
      <p>
        {activity.joined_count} going, {activity.spaces_left} left
      </p>
      <JoinButton
        activity={activity}
        viewerId="ana"
        standing={standing}
        now={NOW.getTime()}
        onChange={(change) => setActivity({ ...activity, ...change })}
      />
    </article>
  );
}

const show = (
  given: Partial<typeof sunsetWalk> = {},
  standing: Standing = "verified",
) =>
  render(
    <ToastProvider>
      <Activity given={given} standing={standing} />
    </ToastProvider>,
    { wrapper: RedirectBoundary },
  );
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => act(async () => fireEvent.click(button(name)));
const goOffline = () =>
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);

beforeEach(() => {
  stubDialogs();
  vi.mocked(useRouter).mockReturnValue({ refresh } as never);
  vi.mocked(joinActivity).mockResolvedValue(done);
  vi.mocked(leaveActivity).mockResolvedValue(done);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe("WEB-UI-01 JoinButton, by who's looking and how the activity stands", () => {
  it("WEB-UI-01 WEB-UI-12 verified: joins in one press, counts them in and says so", async () => {
    show();
    await press("Join");
    expect(joinActivity).toHaveBeenCalledExactlyOnceWith({ id: sunsetWalk.id });
    expect(screen.getByText("5 going, 1 left")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Joined");
    // The button has gone, so the focus goes to the activity.
    expect(screen.getByRole("article")).toHaveFocus();
  });

  it("WEB-UI-01 WEB-UI-12 on the activity's own page: reads the page again, after Undo too", async () => {
    history.replaceState(null, "", PAGE);
    show();
    await press("Join");
    expect(refresh).toHaveBeenCalledOnce();
    await press("Undo");
    expect(refresh).toHaveBeenCalledTimes(2);
    history.replaceState(null, "", "/");
  });

  it("WEB-UI-01 joined: leads to the meeting point, even when it's full", () => {
    show({ has_joined: true, status: "full" });
    expect(
      screen.getByRole("link", { name: "See the meeting point" }),
    ).toHaveAttribute("href", PAGE);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("WEB-UI-01 hosting: leads to its page to manage it", () => {
    show({ host_id: "ana" });
    expect(screen.getByRole("link", { name: "Manage" })).toHaveAttribute(
      "href",
      PAGE,
    );
  });

  it.each<[string, Partial<typeof sunsetWalk>, string]>([
    ["full", { status: "full" }, ERROR_MESSAGES.FULL],
    [
      "started",
      { starts_at: "2027-01-10T12:00:00Z", status: "scheduled" },
      "Joining has closed",
    ],
    [
      "finished",
      { ends_at: "2027-01-10T11:00:00Z", status: "completed" },
      "Joining has closed",
    ],
    ["cancelled", { status: "cancelled" }, "Joining has closed"],
  ])("WEB-UI-01 %s: says so, and can't be pressed", (_, given, name) => {
    show(given);
    expect(button(name)).toBeDisabled();
  });

  it("WEB-UI-01 loading: a second press sends nothing more", async () => {
    let answer!: (result: typeof done) => void;
    vi.mocked(joinActivity).mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    show();
    await press("Join");
    expect(button("Joining…")).toBeDisabled();
    await press("Joining…");
    await act(async () => answer(done));
    expect(joinActivity).toHaveBeenCalledOnce();
  });

  it("WEB-UI-01 offline: can't be pressed, and nothing waits to be sent", async () => {
    const offline = goOffline();
    show();
    expect(button("Join")).toBeDisabled();
    await press("Join");
    offline.mockReturnValue(true);
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(button("Join")).toBeEnabled();
    expect(joinActivity).not.toHaveBeenCalled();
  });

  it("WEB-UI-01 signed out: goes to sign in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { redirect } =
      await vi.importActual<typeof import("next/navigation")>(
        "next/navigation",
      );
    vi.mocked(joinActivity).mockImplementation(async () => redirect("/x"));
    show();
    await press("Join");
    expect(screen.getByText("Leaving")).toBeVisible();
  });
});

describe("WEB-UI-01 JoinButton when joining is refused", () => {
  it.each<ErrorCode>([
    "BLOCKED",
    "SUSPENDED",
    "NOT_ALLOWED",
    "NOT_FOUND",
    "RATE_LIMITED",
    "UNAVAILABLE",
  ])("WEB-UI-01 %s: says why, and leaves the button", async (code) => {
    vi.mocked(joinActivity).mockResolvedValue(refusal(code) as never);
    show();
    await press("Join");
    expect(screen.getByRole("status")).toHaveTextContent(ERROR_MESSAGES[code]);
    expect(button("Join")).toBeEnabled();
  });

  it("WEB-UI-01 a lost connection says so, and Join can be pressed again", async () => {
    vi.mocked(joinActivity).mockRejectedValueOnce(new TypeError("offline"));
    show();
    await press("Join");
    expect(screen.getByRole("status")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    await press("Join");
    expect(screen.getByText("5 going, 1 left")).toBeVisible();
  });

  it.each<[ErrorCode, string]>([
    ["FULL", ERROR_MESSAGES.FULL],
    ["CLOSED", "Joining has closed"],
  ])("WEB-UI-01 %s: says so, and the button follows", async (code, name) => {
    vi.mocked(joinActivity).mockResolvedValue(refusal(code) as never);
    show();
    await press("Join");
    expect(screen.getByRole("status")).toHaveTextContent(ERROR_MESSAGES[code]);
    expect(button(name)).toBeDisabled();
  });

  it("WEB-UI-01 NOT_VERIFIED, as when it was revoked since: reads the page again", async () => {
    vi.mocked(joinActivity).mockResolvedValue(refusal("NOT_VERIFIED") as never);
    show();
    await press("Join");
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("WEB-UI-12 Joined · Undo", () => {
  it("WEB-UI-12 Undo leaves again, and puts everything back", async () => {
    show();
    await press("Join");
    await press("Undo");
    expect(leaveActivity).toHaveBeenCalledExactlyOnceWith({
      id: sunsetWalk.id,
    });
    expect(screen.getByText("4 going, 2 left")).toBeVisible();
    expect(button("Join")).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      ACTIVITY_MESSAGES.left,
    );
  });

  it("WEB-UI-12 an Undo that's refused says why, and they're still going", async () => {
    vi.mocked(leaveActivity).mockResolvedValue(refusal("CLOSED") as never);
    show();
    await press("Join");
    await press("Undo");
    expect(screen.getByRole("status")).toHaveTextContent(ERROR_MESSAGES.CLOSED);
    expect(screen.getByText("5 going, 1 left")).toBeVisible();
  });

  it("WEB-UI-12 taking the last place leaves it full until Undo", async () => {
    show({ spaces_left: 1 });
    await press("Join");
    expect(screen.getByText("5 going, 0 left")).toBeVisible();
    await press("Undo");
    expect(button("Join")).toBeEnabled();
  });
});

describe("WEB-UI-01 JoinButton for someone who isn't verified (S17)", () => {
  it.each<[Standing, string, string, string]>([
    [
      "unverified",
      "Verify to join",
      ERROR_MESSAGES.NOT_VERIFIED,
      "Verify my ID",
    ],
    [
      "checking",
      "Checking your ID",
      VERIFICATION_MESSAGES.checking,
      "See how it's going",
    ],
    [
      "refused",
      "Why can't I join?",
      ERROR_MESSAGES.VERIFICATION_FINAL,
      "See why",
    ],
  ])(
    "WEB-UI-01 %s: explains, and leads to Verify my ID and back",
    async (standing, name, title, link) => {
      show({}, standing);
      await press(name);
      expect(await screen.findByRole("dialog")).toBeVisible();
      expect(
        screen.getByRole("heading", { level: 2, name: title }),
      ).toBeVisible();
      expect(screen.getByRole("link", { name: link })).toHaveAttribute(
        "href",
        `/verify?next=${encodeURIComponent(PAGE)}`,
      );
      expect(joinActivity).not.toHaveBeenCalled();
      await press(standing === "unverified" ? "Not now" : "Keep browsing");
      expect(screen.queryByRole("dialog")).toBeNull();
    },
  );
});
