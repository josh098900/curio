// S40 in the browser (WEB-UI-27): each field's errors, the pin, what each answer from the server
// shows, and starting from a rejected application. The action and the picker are stand-ins; their
// own tests cover them.
import {
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  HOSTEL_ALREADY_PENDING,
  HOSTEL_MESSAGES,
  type ErrorCode,
  type HostelField,
} from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alfamaDetails, alfamaRest } from "../../../test/hostels";
import type { PinnedPlace } from "@/shared/places/PinPicker";
import { applyHostel } from "./actions";
import { HostelApplicationForm } from "./HostelApplicationForm";

vi.mock("./actions", () => ({ applyHostel: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: vi.fn(),
}));

const LISBON: PinnedPlace = {
  point: alfamaRest.location,
  timeZone: alfamaRest.timezone,
};
/** Gives the form a pin in Lisbon when its button is pressed. */
vi.mock("@/shared/places/PinPicker", () => ({
  PinPicker: function Picker({
    onUse,
    onClose,
  }: {
    onUse: (place: PinnedPlace) => void;
    onClose: () => void;
  }) {
    const use = () => {
      onUse(LISBON);
      onClose();
    };
    return <button onClick={use}>Use this location</button>;
  },
}));

const push = vi.fn();
const refresh = vi.fn();
beforeEach(() => {
  vi.mocked(useRouter).mockReturnValue({ push, refresh } as never);
  vi.mocked(applyHostel).mockResolvedValue({ ok: true, data: undefined });
});
afterEach(() => void vi.resetAllMocks());

/** The control that shows each field's mark. */
const CONTROL = {
  name: () => screen.getByLabelText("Hostel name"),
  address: () => screen.getByLabelText("Address"),
  city: () => screen.getByLabelText("City"),
  country: () => screen.getByLabelText("Country"),
  location: () => screen.getByRole("group", { name: "Location" }),
  website: () => screen.getByLabelText(/^Website/),
  contact_email: () => screen.getByLabelText("Contact email"),
  contact_phone: () => screen.getByLabelText(/^Contact phone/),
  applicant_role: () => screen.getByLabelText("Your role at the hostel"),
} satisfies Partial<Record<HostelField, () => HTMLElement>>;
type Shown = keyof typeof CONTROL;
/** The fields that aren't the pin. */
const TYPED = [
  "name",
  "address",
  "city",
  "country",
  "website",
  "contact_email",
  "contact_phone",
  "applicant_role",
] as const;

const open = (rejected: typeof alfamaRest | null = null) =>
  render(
    <HostelApplicationForm
      countries={[
        { code: "PT", name: "Portugal" },
        { code: "ES", name: "Spain" },
      ]}
      rejected={rejected}
    />,
  );
const type = (field: Shown, value: string) =>
  fireEvent.change(CONTROL[field](), { target: { value } });
const press = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));
const submit = () => press("Submit application");
const marked = () => [
  ...document.querySelectorAll('[aria-invalid="true"], [data-invalid]'),
];
const refuse = (code: ErrorCode, fields: Record<string, string> = {}) =>
  vi.mocked(applyHostel).mockResolvedValue({
    ok: false,
    code,
    message: ERROR_MESSAGES[code],
    fields,
  });

describe("WEB-UI-27 filling in an application", () => {
  it("WEB-UI-27 sends every field, with the pin and its time zone, then shows where it stands", async () => {
    open();
    for (const field of TYPED) type(field, alfamaDetails[field]!);
    await press("Set location");
    fireEvent.click(await screen.findByText("Use this location"));
    expect(CONTROL.location()).toHaveTextContent("Set on the map");
    await submit();
    expect(applyHostel).toHaveBeenCalledExactlyOnceWith(alfamaDetails);
    expect(push).toHaveBeenCalledWith("/profile/hostel");
  });

  it("WEB-UI-27 empty, it marks what's required, each with its message, and the first takes the focus", async () => {
    open();
    await submit();
    const required: Shown[] = [
      "name",
      "address",
      "city",
      "country",
      "location",
      "contact_email",
      "applicant_role",
    ];
    expect(marked()).toEqual(required.map((field) => CONTROL[field]()));
    for (const field of required)
      expect(CONTROL[field]()).toHaveAccessibleDescription(
        expect.stringContaining(HOSTEL_MESSAGES[field]),
      );
    expect(CONTROL.name()).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.INVALID_INPUT,
    );
    expect(applyHostel).not.toHaveBeenCalled();
  });

  it.each([
    ["name", "a"],
    ["address", "Rua"],
    ["city", ""],
    ["country", ""],
    ["website", "http://alfama-rest.example"],
    ["contact_email", "desk"],
    ["contact_phone", "021 000 0000"],
    ["applicant_role", "x"],
  ] as const)(
    "WEB-UI-27 a wrong %s is marked with its message, keeps what's typed, and is unmarked once right",
    async (field, wrong) => {
      open(alfamaRest);
      type(field, wrong);
      expect(marked()).toEqual([]);
      await submit();
      expect(marked()).toEqual([CONTROL[field]()]);
      expect(CONTROL[field]()).toHaveFocus();
      expect(CONTROL[field]()).toHaveAccessibleDescription(
        expect.stringContaining(HOSTEL_MESSAGES[field]),
      );
      expect(CONTROL[field]()).toHaveValue(wrong);
      type(field, alfamaDetails[field]!);
      expect(marked()).toEqual([]);
      expect(applyHostel).not.toHaveBeenCalled();
    },
  );

  it("WEB-UI-27 with only the pin missing, its button takes the focus, and setting it clears the mark", async () => {
    open({ ...alfamaRest, location: null as never, timezone: "" });
    await submit();
    expect(screen.getByRole("button", { name: "Set location" })).toHaveFocus();
    expect(marked()).toEqual([CONTROL.location()]);
    await press("Set location");
    fireEvent.click(await screen.findByText("Use this location"));
    expect(marked()).toEqual([]);
  });

  it("WEB-UI-27 without a website or phone, it's still sent", async () => {
    open({ ...alfamaRest, website: null, contact_phone: null });
    await submit();
    expect(applyHostel).toHaveBeenCalledWith({
      ...alfamaDetails,
      website: "",
      contact_phone: "",
    });
  });
});

it("WEB-UI-27 a hidden character in the name is refused in its own words", async () => {
  open(alfamaRest);
  type("name", "Alfama\u202e Rest");
  await submit();
  expect(CONTROL.name()).toHaveAccessibleDescription(
    expect.stringContaining(FIELD_RULE_MESSAGES.hidden_characters),
  );
});

describe("WEB-UI-27 the server's answers", () => {
  it("WEB-UI-27 with the connection lost, it says so, keeps the form, and sends the same again", async () => {
    vi.mocked(applyHostel).mockRejectedValueOnce(new TypeError("offline"));
    open(alfamaRest);
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    await submit();
    const [first, second] = vi.mocked(applyHostel).mock.calls;
    expect(second).toEqual(first);
    expect(push).toHaveBeenCalledWith("/profile/hostel");
  });

  it("WEB-UI-27 with another application pending, it says so and leads to it", async () => {
    refuse("NOT_ALLOWED");
    open(alfamaRest);
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(HOSTEL_ALREADY_PENDING);
    expect(
      screen.getByRole("link", { name: "See your application" }),
    ).toHaveAttribute("href", "/profile/hostel");
    expect(CONTROL.name()).toHaveValue(alfamaRest.name);
  });

  it("WEB-UI-27 suspended, it says so", async () => {
    refuse("SUSPENDED");
    open(alfamaRest);
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.SUSPENDED,
    );
  });

  it("WEB-UI-27 no longer verified, it reads the page again, which shows how to be", async () => {
    refuse("NOT_VERIFIED");
    open(alfamaRest);
    await submit();
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("WEB-UI-27 a time zone only the server refuses is marked on the location", async () => {
    refuse("INVALID_INPUT", { timezone: "Check this" });
    open(alfamaRest);
    await submit();
    expect(marked()).toEqual([CONTROL.location()]);
  });
});

it("WEB-UI-27 applying again starts from the rejected application's details", () => {
  open({ ...alfamaRest, status: "rejected" });
  for (const field of TYPED)
    expect(CONTROL[field]()).toHaveValue(alfamaDetails[field]);
  expect(CONTROL.location()).toHaveTextContent("Set on the map");
});
