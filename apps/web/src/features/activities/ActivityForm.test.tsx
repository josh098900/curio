// S24 in the browser: the form's verdicts, which match the server's (WEB-UI-03), working it by
// keyboard, whose time zone the times are in, and what each answer from the server shows
// (WEB-UI-20). The action and the meeting point picker are stand-ins; their own tests cover them.
import {
  ACTIVITY_MESSAGES,
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  type ActivityInput,
  type ErrorCode,
} from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { redirect, useRouter } from "next/navigation";
import { Component, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITY_CASES, readyDraft } from "../../../test/activity-cases";
import { NOW, pinTheClock } from "../../../test/fake-supabase";
import { useToast } from "@/shared/ui/Toast";
import { createActivity } from "./actions";
import type { ActivityDraft, MeetingPoint } from "./activityDraft";
import { ActivityForm } from "./ActivityForm";
import { useDeviceTimeZone } from "./timeZones";

vi.mock("./actions", () => ({ createActivity: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: vi.fn(),
}));
vi.mock("@/shared/ui/Toast", () => ({ useToast: vi.fn() }));
vi.mock("./timeZones", async (original) => ({
  ...(await original<typeof import("./timeZones")>()),
  useDeviceTimeZone: vi.fn(),
}));

/** What the stand-in picker gives the form when its button is pressed. */
let picked: MeetingPoint;
vi.mock("./MeetingPointPicker", () => ({
  default: function Picker({
    onUse,
    onClose,
  }: {
    onUse: (meetingPoint: MeetingPoint) => void;
    onClose: () => void;
  }) {
    const use = () => {
      onUse(picked);
      onClose();
    };
    return <button onClick={use}>Use this meeting point</button>;
  },
}));

const push = vi.fn();
const refresh = vi.fn();
const showToast = vi.fn();

beforeEach(() => {
  pinTheClock();
  vi.mocked(useDeviceTimeZone).mockReturnValue("Europe/London");
  vi.mocked(useRouter).mockReturnValue({ push, refresh } as never);
  vi.mocked(useToast).mockReturnValue(showToast);
  answer({ madeEarlier: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

const answer = ({ madeEarlier }: { madeEarlier: boolean }) =>
  vi
    .mocked(createActivity)
    .mockResolvedValue({ ok: true, data: { id: "a", madeEarlier } });

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));
async function pickPoint(meetingPoint: MeetingPoint) {
  picked = meetingPoint;
  await press(/^(Set|Change) meeting point$/);
  fireEvent.click(await screen.findByText("Use this meeting point"));
}

/** Fills in the form as someone would, leaving out what the draft leaves empty. */
async function fillIn(
  changes: Partial<ActivityDraft> = {},
  wrapper?: ComponentType<{ children: ReactNode }>,
) {
  const draft = { ...readyDraft, ...changes };
  render(<ActivityForm />, { wrapper });
  type("Title", draft.title);
  type(/^Description/, draft.description);
  if (draft.category) fireEvent.click(screen.getByLabelText("Outdoors"));
  type("Starts", draft.start);
  type("Ends", draft.end);
  type("General area", draft.area);
  type("Spaces", draft.spaces);
  if (draft.meetingPoint) await pickPoint(draft.meetingPoint);
}

const pointField = () => screen.getByRole("group", { name: "Meeting point" });
/** The control, or the group of them, that shows each field's mark. */
const CONTROL: Record<string, () => HTMLElement> = {
  title: () => screen.getByLabelText("Title"),
  description: () => screen.getByLabelText(/^Description/),
  category: () => screen.getByRole("radiogroup", { name: "Category" }),
  timezone: () => screen.getByLabelText("Starts"),
  starts_at: () => screen.getByLabelText("Starts"),
  ends_at: () => screen.getByLabelText("Ends"),
  area_label: () => screen.getByLabelText("General area"),
  max_participants: () => screen.getByLabelText("Spaces"),
  meeting_point: pointField,
  meeting_note: pointField,
};
const marked = () => [
  ...document.querySelectorAll('[aria-invalid="true"], [data-invalid]'),
];

describe("WEB-UI-03 the form's verdicts", () => {
  it.each(ACTIVITY_CASES)(
    "WEB-UI-03 $name",
    async ({ changes, refused, now }) => {
      vi.setSystemTime(now ?? NOW);
      await fillIn(changes);
      await press("Publish");
      expect(createActivity).toHaveBeenCalledTimes(refused.length ? 0 : 1);
      expect(marked()).toEqual(refused.map((field) => CONTROL[field]()));
      if (refused.length)
        expect(screen.getByRole("alert")).toHaveTextContent(
          ERROR_MESSAGES.INVALID_INPUT,
        );
    },
  );

  it("WEB-UI-03 says what's wrong with a time the clocks skip", async () => {
    vi.setSystemTime(new Date("2027-03-20T12:00:00Z"));
    await fillIn({ start: "2027-03-28T01:30", end: "2027-03-28T03:00" });
    await press("Publish");
    expect(CONTROL.starts_at()).toHaveAccessibleDescription(
      ACTIVITY_MESSAGES.skipped,
    );
  });

  it("WEB-UI-03 moves the focus to the first control to fix", async () => {
    await fillIn({ category: "", spaces: "0" });
    await press("Publish");
    expect(screen.getByLabelText("Going out")).toHaveFocus();
    fireEvent.click(screen.getByLabelText("Outdoors"));
    await press("Publish");
    expect(CONTROL.max_participants()).toHaveFocus();
  });

  it("WEB-UI-03 with only the meeting point missing, its button takes the focus", async () => {
    await fillIn({ meetingPoint: null });
    await press("Publish");
    expect(
      screen.getByRole("button", { name: "Set meeting point" }),
    ).toHaveFocus();
    expect(pointField()).toHaveAccessibleDescription(
      new RegExp(ACTIVITY_MESSAGES.no_meeting_point),
    );
  });

  it("WEB-UI-03 every control is one the keyboard reaches, named and in reading order", async () => {
    await fillIn();
    const controls = [
      ...document.querySelectorAll<HTMLElement>("input, textarea, button"),
    ];
    expect(controls.every((control) => control.tabIndex === 0)).toBe(true);
    for (const control of controls) expect(control).toHaveAccessibleName();
    expect(controls.at(-1)).toHaveTextContent("Publish");
  });
});

describe("WEB-UI-03 a field's mark, once Publish has been pressed", () => {
  it("WEB-UI-03 goes when the field is right, without moving the focus, and changes while it isn't", async () => {
    await fillIn({ title: "", spaces: "0" });
    await press("Publish");
    const title = CONTROL.title();
    act(() => title.focus());
    type("Title", "Go");
    expect(title).toHaveAccessibleDescription(
      new RegExp(FIELD_RULE_MESSAGES.too_short),
    );
    type("Title", "Go for a run");
    expect(title).toHaveFocus();
    expect(marked()).toEqual([CONTROL.max_participants()]);
  });

  it("WEB-UI-03 goes from the end when an earlier start puts it right", async () => {
    await fillIn({ start: "2027-01-10T20:30", end: "2027-01-10T20:00" });
    await press("Publish");
    expect(marked()).toEqual([CONTROL.ends_at()]);
    type("Starts", "2027-01-10T18:30");
    expect(marked()).toEqual([]);
  });

  it("WEB-UI-03 goes from the start when the meeting point's time zone puts it right", async () => {
    // Ten minutes away in Madrid, and over an hour away in Lisbon.
    vi.mocked(useDeviceTimeZone).mockReturnValue("Europe/Madrid");
    await fillIn({
      start: "2027-01-10T13:10",
      end: "2027-01-10T14:00",
      meetingPoint: null,
    });
    await press("Publish");
    expect(marked()).toEqual([CONTROL.starts_at(), pointField()]);
    await pickPoint(readyDraft.meetingPoint!);
    expect(marked()).toEqual([]);
  });

  it("WEB-UI-03 never appears on a field before Publish is pressed again", async () => {
    await fillIn({ spaces: "0" });
    await press("Publish");
    type("Title", "");
    expect(marked()).toEqual([CONTROL.max_participants()]);
  });
});

describe("WEB-UI-03 the end a start fills in", () => {
  it("WEB-UI-03 is two hours later, into the next day if need be", () => {
    render(<ActivityForm />);
    type("Starts", "2027-01-31T22:30");
    expect(CONTROL.ends_at()).toHaveValue("2027-02-01T00:30");
  });

  it("WEB-UI-03 follows the start until the host sets their own, which stays", () => {
    render(<ActivityForm />);
    type("Starts", "2027-01-10T19:30");
    type("Starts", "2027-01-10T18:00");
    expect(CONTROL.ends_at()).toHaveValue("2027-01-10T20:00");
    type("Ends", "2027-01-10T23:00");
    type("Starts", "2027-01-10T19:00");
    expect(CONTROL.ends_at()).toHaveValue("2027-01-10T23:00");
  });

  it("WEB-UI-03 is filled in again once the host empties it", () => {
    render(<ActivityForm />);
    type("Starts", "2027-01-10T19:30");
    type("Ends", "");
    type("Starts", "2027-01-10T18:00");
    expect(CONTROL.ends_at()).toHaveValue("2027-01-10T20:00");
  });

  it("WEB-UI-03 is an hour later still when the clocks skip that time, and follows the start as ever", () => {
    render(<ActivityForm />);
    type("Starts", "2027-03-27T23:30");
    expect(CONTROL.ends_at()).toHaveValue("2027-03-28T02:30");
    type("Starts", "2027-03-27T20:00");
    expect(CONTROL.ends_at()).toHaveValue("2027-03-27T22:00");
  });

  it("WEB-UI-03 allows for the meeting point's clocks once it's chosen", async () => {
    await fillIn({ meetingPoint: null, end: "" });
    type("Starts", "2027-03-27T23:30");
    expect(CONTROL.ends_at()).toHaveValue("2027-03-28T02:30");
    // Madrid's clocks skip from 2 am to 3 am, and not from 1 am as London's do.
    await pickPoint({ ...readyDraft.meetingPoint!, timeZone: "Europe/Madrid" });
    expect(CONTROL.ends_at()).toHaveValue("2027-03-28T01:30");
  });

  it("WEB-UI-03 stays empty when the host empties it, until the start changes", () => {
    render(<ActivityForm />);
    type("Starts", "2027-01-10T19:30");
    type("Ends", "");
    type("Title", "Sunset walk");
    expect(CONTROL.ends_at()).toHaveValue("");
  });

  it("WEB-UI-03 is empty while the start isn't a date, such as a year typed too long", () => {
    render(<ActivityForm />);
    type("Starts", "12027-01-10T19:30");
    expect(CONTROL.ends_at()).toHaveValue("");
  });
});

describe("WEB-UI-03 whose time zone the times are in", () => {
  /** On Portugal's side of the river, which the map's rough borders give to Spain. */
  const valenca: MeetingPoint = {
    point: { lat: 42.0283, lng: -8.6433 },
    timeZone: "Europe/Madrid",
    note: "",
  };
  const sentZone = () =>
    (vi.mocked(createActivity).mock.calls.at(-1)![0] as ActivityInput).timezone;

  it("WEB-UI-03 the device's until there's a meeting point, then the meeting point's, and says so", async () => {
    await fillIn({ meetingPoint: null });
    const when = screen.getByRole("group", { name: "When" });
    expect(when).toHaveAccessibleDescription(
      "London time, until you set the meeting point",
    );
    await pickPoint(readyDraft.meetingPoint!);
    expect(when).toHaveAccessibleDescription(
      "Lisbon time, taken from the meeting point",
    );
    expect(
      screen.getByText("Lisbon time, taken from the meeting point"),
    ).toHaveAttribute("role", "status");
  });

  it("WEB-UI-03 the host can use the device's when the two differ, and change back", async () => {
    vi.mocked(useDeviceTimeZone).mockReturnValue("Europe/Lisbon");
    await fillIn({ meetingPoint: valenca });
    await press("Use Lisbon time instead");
    expect(
      screen.getByText("Lisbon time, taken from this device"),
    ).toBeVisible();
    await press("Publish");
    expect(sentZone()).toBe("Europe/Lisbon");
    await press("Use Madrid time instead");
    await press("Publish");
    expect(sentZone()).toBe("Europe/Madrid");
  });

  it("WEB-UI-03 the choice is offered when the two differ only by the end, on a night the clocks change", async () => {
    vi.setSystemTime(new Date("2027-03-20T12:00:00Z"));
    await fillIn({
      start: "2027-03-28T00:30",
      end: "2027-03-28T02:30",
      meetingPoint: { ...valenca, timeZone: "Africa/Accra" },
    });
    expect(
      screen.getByRole("button", { name: "Use London time instead" }),
    ).toBeVisible();
  });

  it("WEB-UI-03 the device's stays chosen when the meeting point moves", async () => {
    await fillIn({ meetingPoint: valenca });
    await press("Use London time instead");
    await pickPoint({ ...valenca, timeZone: "Europe/Paris" });
    expect(
      screen.getByText("London time, taken from this device"),
    ).toBeVisible();
  });

  it("WEB-UI-03 there's no choice between zones that tell the same time, whatever they're called", async () => {
    vi.mocked(useDeviceTimeZone).mockReturnValue("Asia/Calcutta");
    await fillIn({ meetingPoint: { ...valenca, timeZone: "Asia/Kolkata" } });
    expect(screen.queryByRole("button", { name: /time instead$/ })).toBeNull();
  });
});

describe("WEB-UI-20 publishing", () => {
  const refuse = (code: ErrorCode, fields: Record<string, string> = {}) =>
    vi.mocked(createActivity).mockResolvedValue({
      ok: false,
      code,
      message: ERROR_MESSAGES[code],
      fields,
    });
  const said = () => vi.mocked(showToast).mock.calls.at(-1)?.[0].message;

  it("WEB-UI-20 published, it says so and goes to Discover", async () => {
    await fillIn();
    await press("Publish");
    expect(said()).toBe(ACTIVITY_MESSAGES.published);
    expect(push).toHaveBeenCalledWith("/");
  });

  it("WEB-UI-20 published by the first try, it never says changes were lost, even with the server's clocks apart", async () => {
    await fillIn();
    answer({ madeEarlier: true });
    await press("Publish");
    expect(said()).toBe(ACTIVITY_MESSAGES.published);
  });

  it("WEB-UI-20 with the connection lost, it keeps the form, and a retry sends the same id, so it can't make a second activity", async () => {
    vi.mocked(createActivity).mockRejectedValue(new TypeError("offline"));
    await fillIn();
    await press("Publish");
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    answer({ madeEarlier: true });
    await press("Publish");
    const [first, second] = vi
      .mocked(createActivity)
      .mock.calls.map(([input]) => (input as ActivityInput).id);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
    expect(said()).toBe(ACTIVITY_MESSAGES.published);
  });

  it.each([
    [true, ACTIVITY_MESSAGES.published_without_changes],
    [false, ACTIVITY_MESSAGES.published],
  ])(
    "WEB-UI-20 changed after a lost answer, it says whether the changes were published (first try published: %s)",
    async (madeEarlier, message) => {
      refuse("UNAVAILABLE");
      await fillIn();
      await press("Publish");
      type("Title", "Sunset run along the river");
      answer({ madeEarlier });
      await press("Publish");
      expect(said()).toBe(message);
    },
  );

  it("WEB-UI-20 at the limit, it says when another can be made, and keeps the form", async () => {
    refuse("RATE_LIMITED");
    await fillIn();
    await press("Publish");
    expect(screen.getByRole("alert")).toHaveTextContent(
      ACTIVITY_MESSAGES.limit_reached,
    );
    expect(CONTROL.title()).toHaveValue(readyDraft.title);
  });

  it.each(["SUSPENDED", "NOT_ALLOWED"] as const)(
    "WEB-UI-20 refused with %s, it says why",
    async (code) => {
      refuse(code);
      await fillIn();
      await press("Publish");
      expect(screen.getByRole("alert")).toHaveTextContent(ERROR_MESSAGES[code]);
    },
  );

  it("WEB-UI-20 no longer verified, it reads the page again", async () => {
    refuse("NOT_VERIFIED");
    await fillIn();
    await press("Publish");
    expect(refresh).toHaveBeenCalled();
  });

  it("WEB-UI-20 signed out, it lets the action send the browser to sign in", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(createActivity).mockImplementation(async () =>
      redirect("/sign-in"),
    );
    class Router extends Component<{ children: ReactNode }> {
      state = { leaving: false };
      static getDerivedStateFromError = () => ({ leaving: true });
      render = () => (this.state.leaving ? "Leaving" : this.props.children);
    }
    await fillIn({}, Router);
    await press("Publish");
    expect(screen.getByText("Leaving")).toBeInTheDocument();
  });

  it("WEB-UI-20 a field only the server refuses is marked too, and takes the focus", async () => {
    refuse("INVALID_INPUT", { starts_at: ACTIVITY_MESSAGES.too_soon });
    await fillIn();
    await press("Publish");
    expect(CONTROL.starts_at()).toHaveAccessibleDescription(
      ACTIVITY_MESSAGES.too_soon,
    );
    expect(CONTROL.starts_at()).toHaveFocus();
  });

  it("WEB-UI-20 Clear empties the form", async () => {
    await fillIn();
    await press("Clear");
    expect(CONTROL.title()).toHaveValue("");
    expect(screen.getByLabelText("Outdoors")).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: "Set meeting point" }),
    ).toBeVisible();
  });
});
