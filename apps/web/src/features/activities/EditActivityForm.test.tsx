// S26 in the browser (WEB-UI-33): what the form opens with, what each answer shows, and that a refusal
// keeps it. What's sent of it, and only that, is checked with the action. The fields are the create
// form's, whose own tests cover them.
import { ACTIVITY_MESSAGES, ERROR_MESSAGES } from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hostedWalk } from "../../../test/activities";
import { refusal } from "../../../test/answers";
import { NOW, pinTheClock } from "../../../test/fake-supabase";
import { isUpToDate } from "@/shared/changes";
import { useToast } from "@/shared/ui/Toast";
import { updateActivity } from "./actions";
import { draftOf } from "./draftOf";
import { EditActivityForm } from "./EditActivityForm";

vi.mock("./actions", () => ({ updateActivity: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: vi.fn(),
}));
vi.mock("@/shared/ui/Toast", () => ({ useToast: vi.fn() }));

const push = vi.fn();
const showToast = vi.fn();
const PAGE = `/activities/${hostedWalk.id}`;

beforeEach(() => {
  pinTheClock();
  vi.mocked(useRouter).mockReturnValue({ push } as never);
  vi.mocked(useToast).mockReturnValue(showToast);
  vi.mocked(updateActivity).mockResolvedValue({ ok: true, data: undefined });
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

const show = (activity = hostedWalk) =>
  render(
    <EditActivityForm
      id={activity.id}
      initial={draftOf(activity)}
      going={activity.joined_count}
    />,
  );
const field = (label: string | RegExp) => screen.getByLabelText(label);
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const save = () =>
  act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Save changes" })),
  );

describe("WEB-UI-33 the form for changing an activity", () => {
  it("WEB-UI-33 opens with what the activity says now, in its own time zone, and how many are going", () => {
    show({ ...hostedWalk, timezone: "Europe/Madrid" });
    expect(field("Title")).toHaveValue("Sunset walk to the viewpoint");
    expect(field("Outdoors")).toBeChecked();
    expect(field(/^Description/)).toHaveValue(hostedWalk.description);
    expect(field("Starts")).toHaveValue("2027-01-10T20:30");
    expect(field("Ends")).toHaveValue("2027-01-10T22:00");
    // The host chose Madrid's time, though the meeting point is in Lisbon.
    expect(screen.getByText("Madrid time, as you chose")).toBeVisible();
    expect(field("General area")).toHaveValue("Alfama");
    expect(screen.getByText("By the fountain, blue cap")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Change meeting point" }),
    ).toBeVisible();
    expect(field("Spaces")).toHaveValue(6);
    expect(field("Spaces")).toHaveAccessibleDescription(/^2 going now\./);
    expect(
      screen.getByText(
        "Everyone going will be told if the time or place changes.",
      ),
    ).toBeVisible();
  });

  it("WEB-UI-33 saved, it goes back to the activity, says so, and Discover searches again", async () => {
    show();
    type("Title", "Moonrise walk");
    await save();
    const [sent] = vi.mocked(updateActivity).mock.calls[0];
    expect(sent).toMatchObject({
      input: { id: hostedWalk.id, title: "Moonrise walk" },
      original: { id: hostedWalk.id, title: hostedWalk.title },
    });
    expect(showToast).toHaveBeenCalledWith({
      message: ACTIVITY_MESSAGES.changed,
    });
    expect(push).toHaveBeenCalledExactlyOnceWith(PAGE);
    expect(isUpToDate(NOW.getTime() - 1)).toBe(false);
  });

  it("WEB-UI-33 too few spaces for the people going: marked, and not sent", async () => {
    show();
    type("Spaces", "1");
    await save();
    expect(updateActivity).not.toHaveBeenCalled();
    expect(field("Spaces")).toHaveFocus();
    expect(field("Spaces")).toHaveAccessibleDescription(
      /2 people are going, so keep at least 2 spaces\./,
    );
  });

  it("WEB-UI-33 more people joined meanwhile: says so beside the spaces", async () => {
    vi.mocked(updateActivity).mockResolvedValue(
      refusal("INVALID_INPUT", { max_participants: "Check this" }) as never,
    );
    show();
    type("Spaces", "2");
    await save();
    expect(field("Spaces")).toHaveValue(2);
    expect(field("Spaces")).toHaveAccessibleDescription(
      new RegExp(ACTIVITY_MESSAGES.more_have_joined),
    );
  });

  it("WEB-UI-33 another field only the server refuses is marked with its own message", async () => {
    vi.mocked(updateActivity).mockResolvedValue(
      refusal("INVALID_INPUT", {
        starts_at: ACTIVITY_MESSAGES.too_soon,
      }) as never,
    );
    show();
    await save();
    expect(field("Starts")).toHaveFocus();
    expect(field("Starts")).toHaveAccessibleDescription(
      ACTIVITY_MESSAGES.too_soon,
    );
    expect(field("Spaces")).not.toHaveAttribute("aria-invalid");
  });

  it.each([
    [
      "started since it opened",
      () => Promise.resolve(refusal("CLOSED")),
      ERROR_MESSAGES.CLOSED,
    ],
    [
      "the connection lost",
      () => Promise.reject(new TypeError("offline")),
      ERROR_MESSAGES.UNAVAILABLE,
    ],
  ])(
    "WEB-UI-33 %s: says so, and keeps what was typed",
    async (_, answer, message) => {
      vi.mocked(updateActivity).mockImplementation(answer as never);
      show();
      type("Title", "Moonrise walk");
      await save();
      expect(screen.getByRole("alert")).toHaveTextContent(message);
      expect(field("Title")).toHaveValue("Moonrise walk");
      expect(push).not.toHaveBeenCalled();
    },
  );

  it("WEB-UI-33 Back goes to the activity", () => {
    show();
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute(
      "href",
      PAGE,
    );
  });
});
