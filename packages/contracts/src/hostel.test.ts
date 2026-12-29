// A hostel application's input rules (UT-VAL-19), which apply_hostel checks again.
import { describe, expect, it } from "vitest";
import { FIELD_RULE_MESSAGES } from "./errors";
import { checkHostel, HOSTEL_MESSAGES } from "./hostel";

const VALID = {
  name: "Alfama Rest",
  address: "Rua do Teste 7",
  city: "Lisbon",
  country: "PT",
  location: { lat: 38.7114, lng: -9.13 },
  timezone: "Europe/Lisbon",
  website: "https://alfama-rest.example",
  contact_email: "desk@alfama-rest.example",
  contact_phone: "+351 21 000 0000",
  applicant_role: "Manager",
};

/** What's said about VALID with these changes, by field: {} when it's accepted. */
function refused(changes: Partial<Record<keyof typeof VALID, unknown>>) {
  const verdict = checkHostel({ ...VALID, ...changes });
  return "messages" in verdict ? verdict.messages : {};
}
/** An address of this length. */
const website = (length: number) =>
  "https://hostel.example/".padEnd(length, "x");
const email = (length: number) => "@hostel.example".padStart(length, "x");

describe("UT-VAL-19 a hostel application", () => {
  it("UT-VAL-19 becomes apply_hostel's details, its text as stored and blanks as none", () => {
    expect(
      checkHostel({
        ...VALID,
        name: "  Cafe\u0301 Rest ",
        location: { ...VALID.location, accuracy: 12 },
        website: "  ",
        contact_email: " desk@alfama-rest.example ",
        contact_phone: "",
      }),
    ).toEqual({
      value: {
        ...VALID,
        name: "Caf\u00e9 Rest",
        website: null,
        contact_phone: null,
      },
    });
  });

  it("UT-VAL-19 names every field to put right, in the order apply_hostel checks them", () => {
    const verdict = checkHostel({});
    expect(Object.entries("messages" in verdict && verdict.messages)).toEqual(
      (
        [
          "name",
          "address",
          "city",
          "country",
          "location",
          "timezone",
          "contact_email",
          "applicant_role",
        ] as const
      ).map((field) => [field, HOSTEL_MESSAGES[field]]),
    );
  });

  it.each([
    ["name", 2, 100],
    ["address", 5, 200],
    ["city", 1, 100],
    ["applicant_role", 2, 60],
  ] as const)(
    "UT-VAL-19 a %s of %i to %i characters is accepted, and no other",
    (field, min, max) => {
      const message = { [field]: HOSTEL_MESSAGES[field] };
      expect(refused({ [field]: "x".repeat(min - 1) })).toEqual(message);
      expect(refused({ [field]: "x".repeat(min) })).toEqual({});
      expect(refused({ [field]: "x".repeat(max) })).toEqual({});
      expect(refused({ [field]: "x".repeat(max + 1) })).toEqual(message);
    },
  );

  it("UT-VAL-19 a website is at most 200 characters", () => {
    expect(refused({ website: website(200) })).toEqual({});
    expect(refused({ website: website(201) })).toEqual({
      website: HOSTEL_MESSAGES.website,
    });
  });

  it("UT-VAL-19 a contact email is at most 254 characters", () => {
    expect(refused({ contact_email: email(254) })).toEqual({});
    expect(refused({ contact_email: email(255) })).toEqual({
      contact_email: HOSTEL_MESSAGES.contact_email,
    });
  });

  it("UT-VAL-19 a hidden character in the name is refused in its own words", () => {
    expect(refused({ name: "Alfama\u202e Rest" })).toEqual({
      name: FIELD_RULE_MESSAGES.hidden_characters,
    });
  });

  it.each([
    "http://hostel.example",
    "hostel.example",
    "https://",
    "https://hostel.example/a page",
    "ftp://hostel.example",
  ])("UT-VAL-19 the website %s is refused", (website) => {
    expect(refused({ website })).toEqual({ website: HOSTEL_MESSAGES.website });
  });

  it("UT-VAL-19 a website with a port, a path and a query is accepted", () => {
    expect(
      refused({ website: "https://hostel.example:8443/en/rooms?lang=en" }),
    ).toEqual({});
  });

  it.each(["desk.example", "desk@example", "desk @hostel.example"])(
    "UT-VAL-19 the contact email %s is refused",
    (contact_email) => {
      expect(refused({ contact_email })).toEqual({
        contact_email: HOSTEL_MESSAGES.contact_email,
      });
    },
  );

  it.each([
    "021 000 0000",
    "351210000000",
    "+351 21",
    "+051 21 000 0000",
    "+351  21 000 0000",
    "+1234567890123456",
    "+351-21-000-0000",
  ])("UT-VAL-19 the contact phone %s is refused", (contact_phone) => {
    expect(refused({ contact_phone })).toEqual({
      contact_phone: HOSTEL_MESSAGES.contact_phone,
    });
  });

  it.each(["+1234567", "+123456789012345"])(
    "UT-VAL-19 the contact phone %s is accepted",
    (contact_phone) => {
      expect(refused({ contact_phone })).toEqual({});
    },
  );

  it.each([
    ["country", "XX"],
    ["country", "pt"],
    ["location", { lat: 90.1, lng: 0 }],
    ["timezone", "Europe/Atlantis"],
    ["name", 12],
    ["website", ["https://hostel.example"]],
    ["contact_email", ["desk@hostel.example"]],
    ["contact_phone", 351210000000],
  ] as const)("UT-VAL-19 a %s of %j is refused", (field, value) => {
    expect(refused({ [field]: value })).toEqual({
      [field]: HOSTEL_MESSAGES[field],
    });
  });
});
