// An activity's own page (WEB-UI-25; S10, S19 and S22), for each person who can open it and as the
// activity goes on, and cancelling it from there (WEB-UI-34; S27). What each may see is the database's
// to decide and has its own tests; here the page shows what it's given. JoinButton has its own tests
// too.
import {
  ACTIVITY_MESSAGES,
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  type ActivityDetails,
} from "@curio/contracts";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  anaIsGoing,
  hostedWalk,
  sunsetWalkPage,
} from "../../../test/activities";
import { refusal } from "../../../test/answers";
import { stubDialogs } from "../../../test/fake-browser";
import { standInForTheBrowser, theMapsProps } from "../../../test/fake-map";
import { NOW, pinTheClock } from "../../../test/fake-supabase";
import { isUpToDate } from "@/shared/changes";
import { agree } from "@/shared/map/agreement";
import { ToastProvider } from "@/shared/ui/Toast";
import type { Standing } from "@/shared/ui/VerifyFirst";
import { cancelActivity, leaveActivity } from "./actions";
import { ActivityPage } from "./ActivityPage";
// Loaded before the tests, so none of them waits for it.
import "./PlaceMap";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: vi.fn(),
}));
vi.mock("@vis.gl/react-mapbox", async () =>
  (await import("../../../test/fake-map")).fakeMapbox(),
);
vi.mock("./actions", () => ({
  cancelActivity: vi.fn(),
  joinActivity: vi.fn(),
  leaveActivity: vi.fn(),
}));

const refresh = vi.fn();
const HERE = `/activities/${sunsetWalkPage.id}`;

const show = (activity: ActivityDetails, standing: Standing = "verified") =>
  render(
    <ToastProvider>
      <ActivityPage
        activity={activity}
        viewerId="ana"
        standing={standing}
        readAt={NOW.getTime()}
      />
    </ToastProvider>,
  );
const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => act(async () => fireEvent.click(button(name)));
const section = (name: string) => within(screen.getByRole("region", { name }));
const hasNoSection = (name: string) =>
  expect(screen.queryByRole("region", { name })).toBeNull();

beforeEach(() => {
  pinTheClock();
  standInForTheBrowser();
  stubDialogs();
  agree();
  vi.mocked(useRouter).mockReturnValue({ refresh } as never);
  vi.mocked(leaveActivity).mockResolvedValue({ ok: true, data: undefined });
  vi.mocked(cancelActivity).mockResolvedValue({ ok: true, data: undefined });
});
afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

/** Nothing on the page says exactly where, or who. */
function expectOnlyThePublicPart() {
  hasNoSection("Meeting point");
  hasNoSection("Who's going");
  expect(screen.queryByRole("link", { name: /^Directions/ })).toBeNull();
}

describe("WEB-UI-25 for someone who isn't going", () => {
  it("WEB-UI-25 says what, when, roughly where and with whom, and offers Join", () => {
    show(sunsetWalkPage);
    expect(
      screen.getByRole("heading", { level: 1, name: sunsetWalkPage.title }),
    ).toBeVisible();
    expect(screen.getByText("Alfama").parentElement).toHaveTextContent(
      "Today in Alfama",
    );
    expect(
      screen.getByText("Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time"),
    ).toBeVisible();
    expect(screen.getByText("4 going").parentElement).toHaveTextContent(
      "4 going, 2 spaces left",
    );
    expect(screen.getByText("Hal").parentElement).toHaveTextContent(
      "Hosted by Hal",
    );
    expect(screen.getByText("ID verified")).toBeVisible();
    expect(
      section("About").getByText(sunsetWalkPage.description!),
    ).toBeVisible();
    expect(button("Join")).toBeEnabled();
    expect(
      screen.getByText("Exact meeting point shown once you join"),
    ).toBeVisible();
    expectOnlyThePublicPart();
  });

  it("WEB-UI-25 has no About when the host wrote nothing", () => {
    show({ ...sunsetWalkPage, description: null });
    hasNoSection("About");
  });

  it("WEB-UI-25 shows the area on a map when asked, no closer than its square kilometre", async () => {
    show(sunsetWalkPage);
    await press("Show the area on a map");
    expect(theMapsProps().initialViewState).toMatchObject({
      latitude: sunsetWalkPage.approx_lat,
      longitude: sunsetWalkPage.approx_lng,
    });
    expect(theMapsProps().maxZoom).toBe(14);
  });

  it("WEB-UI-25 full: says so, and Join can't be pressed", () => {
    show({ ...sunsetWalkPage, status: "full", spaces_left: 0 });
    expect(button(ERROR_MESSAGES.FULL)).toBeDisabled();
  });

  it("WEB-UI-25 starting soon: counts down to it", () => {
    show({ ...sunsetWalkPage, starts_at: "2027-01-10T12:25:00Z" });
    expect(screen.getByText("Starts in 25 min")).toBeVisible();
  });

  it.each<[string, Partial<ActivityDetails>, string, string]>([
    [
      "started",
      { starts_at: "2027-01-10T11:00:00Z" },
      "Happening now",
      "This activity has started. Joining closes at the start time.",
    ],
    [
      "finished",
      { starts_at: "2027-01-10T09:00:00Z", ends_at: "2027-01-10T11:00:00Z" },
      "Finished",
      "This activity has finished.",
    ],
    [
      "cancelled",
      { status: "cancelled" },
      "Cancelled",
      "This activity was cancelled.",
    ],
  ])(
    "WEB-UI-25 %s: says so in place of Join",
    (_, given, chip, explanation) => {
      show({ ...sunsetWalkPage, ...given });
      expect(screen.getByText(chip)).toBeVisible();
      expect(screen.getByText(explanation)).toBeVisible();
      expect(screen.queryByRole("button", { name: /join/i })).toBeNull();
      expect(screen.queryByText(/spaces? left|^Starts in/)).toBeNull();
      expectOnlyThePublicPart();
    },
  );
});

describe("WEB-UI-25 for someone going", () => {
  it("WEB-UI-25 the exact point, the host's note and Directions, only for them", async () => {
    show(anaIsGoing);
    await act(() => vi.dynamicImportSettled());
    expect(theMapsProps().initialViewState).toMatchObject({
      latitude: 38.71312,
      longitude: -9.12817,
    });
    const { getByText, getByRole } = section("Meeting point");
    expect(getByText("By the fountain, blue cap")).toBeVisible();
    expect(getByText("Only people going can see this.")).toBeVisible();
    const directions = getByRole("link", { name: /^Directions/ });
    expect(directions).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=38.71312%2C-9.12817",
    );
    expect(directions).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("WEB-UI-25 no note: says nothing in its place", () => {
    show({ ...anaIsGoing, meeting_note: null });
    expect(section("Meeting point").queryByText(/^From the host/)).toBeNull();
  });

  it("WEB-UI-25 names who's going and which is them, and nobody whose profile is hidden", () => {
    show({
      ...anaIsGoing,
      going: [
        ...anaIsGoing.going!,
        { id: "rex", name: null, avatar_path: null },
      ],
    });
    const people = section("Who's going").getAllByRole("listitem");
    expect(people.map(({ textContent }) => textContent)).toEqual([
      "Ana (you)",
      "PPia",
      "?Name not shown",
    ]);
  });

  it("WEB-UI-25 a day after it ends, says the exact point has been deleted", () => {
    show({
      ...anaIsGoing,
      starts_at: "2027-01-08T10:00:00Z",
      ends_at: "2027-01-08T11:00:00Z",
      exact_lat: null,
      exact_lng: null,
      meeting_note: null,
    });
    expect(
      section("Meeting point").getByText(/deleted a day after/),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: /^Directions/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Leave/ })).toBeNull();
  });

  it("WEB-UI-25 cancelled: there's nowhere to go, nor anything to leave", () => {
    show({ ...anaIsGoing, status: "cancelled" });
    expect(screen.getByText("This activity was cancelled.")).toBeVisible();
    hasNoSection("Meeting point");
    expect(section("Who's going").getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Leave/ })).toBeNull();
  });

  it("WEB-UI-25 cancelled with a reason: gives it", () => {
    show({
      ...anaIsGoing,
      status: "cancelled",
      cancel_reason: "Heavy rain is forecast.",
    });
    expect(
      screen.getByText("Heavy rain is forecast.").parentElement,
    ).toHaveTextContent(
      "This activity was cancelled. Reason: “Heavy rain is forecast.”",
    );
  });

  it("WEB-UI-25 its time changed since they joined: says so, and when it is now, until it starts", () => {
    const { unmount } = show({ ...anaIsGoing, time_changed: true });
    expect(screen.getByText("Time changed")).toBeVisible();
    expect(screen.getByText("Time changed.").parentElement).toHaveTextContent(
      "Time changed. It's now Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time.",
    );
    unmount();
    show({
      ...anaIsGoing,
      time_changed: true,
      starts_at: "2027-01-10T11:00:00Z",
    });
    expect(screen.queryByText(/^Time changed/)).toBeNull();
  });

  const revoked = {
    ...anaIsGoing,
    exact_lat: null,
    exact_lng: null,
    meeting_note: null,
    going: null,
  };

  it("WEB-UI-25 their ID check revoked since: asks them to verify again, and they can still leave", async () => {
    show(revoked, "unverified");
    expect(
      screen.getByRole("heading", {
        name: "Verify again to see the meeting point",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Verify my ID" })).toHaveAttribute(
      "href",
      `/verify?next=${encodeURIComponent(HERE)}`,
    );
    expectOnlyThePublicPart();
    await press("Leave this activity");
    await press("Leave");
    expect(leaveActivity).toHaveBeenCalledOnce();
  });

  it("WEB-UI-25 revoked, once it's over: doesn't ask, since verifying would show them nothing", () => {
    show({ ...revoked, status: "cancelled" }, "unverified");
    expect(screen.queryByRole("link", { name: "Verify my ID" })).toBeNull();
  });
});

describe("WEB-UI-25 for the host", () => {
  const edit = () => screen.queryByRole("link", { name: "Edit" });
  const cancel = () => screen.queryByRole("button", { name: /^Cancel/ });

  it("WEB-UI-25 where to meet and who's going, with nothing to join or leave", () => {
    show(hostedWalk);
    expect(screen.getByText("Hosting")).toBeVisible();
    expect(
      section("Meeting point").getByRole("link", { name: /^Directions/ }),
    ).toBeVisible();
    expect(section("Who's going").getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /join|leave/i })).toBeNull();
  });

  it("WEB-UI-25 says when nobody has joined yet", () => {
    show({ ...hostedWalk, going: [], joined_count: 0, age_bands: {} });
    expect(
      section("Who's going").getByText("Nobody has joined yet."),
    ).toBeVisible();
  });

  it("WEB-UI-25 only the host can edit or cancel it", () => {
    const { unmount } = show(hostedWalk);
    expect(edit()).toHaveAttribute("href", `${HERE}/edit`);
    expect(cancel()).toBeEnabled();
    unmount();
    show(anaIsGoing);
    expect(edit()).toBeNull();
    expect(cancel()).toBeNull();
  });

  it("WEB-UI-25 it can be edited until it starts, and cancelled until it ends", () => {
    const started = { ...hostedWalk, starts_at: "2027-01-10T11:00:00Z" };
    const { unmount } = show(started);
    expect(edit()).toBeNull();
    expect(cancel()).toBeEnabled();
    unmount();
    show({ ...started, ends_at: "2027-01-10T11:30:00Z" });
    expect(cancel()).toBeNull();
  });

  it("WEB-UI-25 once cancelled, it can be neither edited nor cancelled again", () => {
    show({ ...hostedWalk, status: "cancelled" });
    expect(edit()).toBeNull();
    expect(cancel()).toBeNull();
  });
});

describe("WEB-UI-25 leaving (S22)", () => {
  const ask = () => press("Leave this activity");

  it("WEB-UI-25 asks first, and Stay changes nothing", async () => {
    show(anaIsGoing);
    await ask();
    expect(
      screen.getByRole("heading", {
        name: "Leave Sunset walk to the viewpoint?",
      }),
    ).toBeVisible();
    expect(
      screen.getByText("Your space opens up for someone else."),
    ).toBeVisible();
    await press("Stay");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(leaveActivity).not.toHaveBeenCalled();
  });

  it("WEB-UI-25 leaves, says so and reads the page again", async () => {
    show(anaIsGoing);
    await ask();
    await press("Leave");
    expect(leaveActivity).toHaveBeenCalledExactlyOnceWith({
      id: anaIsGoing.id,
    });
    expect(screen.getByText(ACTIVITY_MESSAGES.left)).toBeVisible();
    expect(refresh).toHaveBeenCalledOnce();
    // The button that asked goes with their place.
    expect(screen.getByRole("article")).toHaveFocus();
  });

  it("WEB-UI-25 a refusal says why, and they're still going", async () => {
    vi.mocked(leaveActivity).mockResolvedValue(refusal("CLOSED") as never);
    show(anaIsGoing);
    await ask();
    await press("Leave");
    expect(screen.getByText(ERROR_MESSAGES.CLOSED)).toBeVisible();
    expect(refresh).not.toHaveBeenCalled();
    expect(button("Leave this activity")).toHaveFocus();
  });

  it("WEB-UI-25 a lost connection says so, and they can try again", async () => {
    vi.mocked(leaveActivity).mockRejectedValue(new TypeError("offline"));
    show(anaIsGoing);
    await ask();
    await press("Leave");
    expect(screen.getByText(ERROR_MESSAGES.UNAVAILABLE)).toBeVisible();
    expect(button("Leave this activity")).toBeEnabled();
  });

  it("WEB-UI-25 can't be asked for offline, or once it has started", () => {
    const { unmount } = show({
      ...anaIsGoing,
      starts_at: "2027-01-10T11:00:00Z",
    });
    expect(screen.queryByRole("button", { name: /^Leave/ })).toBeNull();
    unmount();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    show(anaIsGoing);
    expect(button("Leave this activity")).toBeDisabled();
  });
});

describe("WEB-UI-34 cancelling (S27)", () => {
  const ask = () => press("Cancel activity");
  const dialog = () => within(screen.getByRole("dialog"));
  const cancelIt = () =>
    act(async () =>
      fireEvent.click(
        dialog().getByRole("button", { name: "Cancel activity" }),
      ),
    );
  const reason = () => dialog().getByLabelText(/^Reason/);
  const give = (value: string) =>
    fireEvent.change(reason(), { target: { value } });

  it.each([
    [0, "Nobody is going yet. This can't be undone."],
    [1, "The 1 person going will be told. This can't be undone."],
    [3, "The 3 people going will be told. This can't be undone."],
  ])(
    "WEB-UI-34 asks first, with %i going, and Keep it changes nothing",
    async (joined_count, warning) => {
      show({ ...hostedWalk, joined_count });
      await ask();
      expect(
        dialog().getByRole("heading", {
          name: "Cancel Sunset walk to the viewpoint?",
        }),
      ).toBeVisible();
      expect(dialog().getByText(warning)).toBeVisible();
      await press("Keep it");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(cancelActivity).not.toHaveBeenCalled();
    },
  );

  it.each(["", "Heavy rain is forecast."])(
    "WEB-UI-34 cancels it with the reason %j, says so and reads the page again",
    async (given) => {
      show(hostedWalk);
      await ask();
      give(given);
      await cancelIt();
      expect(cancelActivity).toHaveBeenCalledExactlyOnceWith({
        id: hostedWalk.id,
        reason: given,
      });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByText(ACTIVITY_MESSAGES.cancelled)).toBeVisible();
      expect(refresh).toHaveBeenCalledOnce();
      expect(isUpToDate(NOW.getTime() - 1)).toBe(false);
      expect(screen.getByRole("article")).toHaveFocus();
    },
  );

  it("WEB-UI-34 a reason of 301 characters is marked, and can't be sent", async () => {
    show(hostedWalk);
    await ask();
    give("a".repeat(301));
    expect(reason()).toHaveAttribute("aria-invalid", "true");
    expect(reason()).toHaveAccessibleDescription(
      new RegExp(FIELD_RULE_MESSAGES.too_long),
    );
    await cancelIt();
    expect(cancelActivity).not.toHaveBeenCalled();
    give("a".repeat(300));
    await cancelIt();
    expect(cancelActivity).toHaveBeenCalledOnce();
  });

  it.each([
    [
      "refused",
      () => Promise.resolve(refusal("CLOSED")),
      ERROR_MESSAGES.CLOSED,
    ],
    [
      "with the connection lost",
      () => Promise.reject(new TypeError("offline")),
      ERROR_MESSAGES.UNAVAILABLE,
    ],
  ])(
    "WEB-UI-34 %s, says why and keeps the reason, to try again",
    async (_, answer, message) => {
      vi.mocked(cancelActivity).mockImplementation(answer as never);
      show(hostedWalk);
      await ask();
      give("Heavy rain is forecast.");
      await cancelIt();
      expect(dialog().getByRole("alert")).toHaveTextContent(message);
      expect(reason()).toHaveValue("Heavy rain is forecast.");
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("WEB-UI-34 can't be asked for offline", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    show(hostedWalk);
    expect(button("Cancel activity")).toBeDisabled();
  });
});
