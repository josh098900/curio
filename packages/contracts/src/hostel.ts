// The input rules for a hostel application (hostels), which apply_hostel checks again in the same
// order. The website, email and phone formats are the hostels table's own CHECKs.

import { isTimeZone } from "./activity";
import { FIELD_RULE_MESSAGES, type FieldRule } from "./errors";
import { isPoint, type Point } from "./location";
import { COUNTRY_CODES } from "./profile";
import { EMAIL, EMAIL_MAX } from "./sign-in";
import { checkRawText, type TextRule } from "./text";

const NAME: TextRule = { min: 2, max: 100, refuseHidden: true };
const ADDRESS: TextRule = { min: 5, max: 200 };
const CITY: TextRule = { min: 1, max: 100 };
const APPLICANT_ROLE: TextRule = { min: 2, max: 60 };
const WEBSITE_LENGTH: TextRule = { min: 0, max: 200 };
const EMAIL_LENGTH: TextRule = { min: 1, max: EMAIL_MAX };
/** The phone's format sets its length. */
const PHONE_LENGTH: TextRule = { min: 0, max: Infinity };

const WEBSITE = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?([/?#]\S*)?$/;
/** A plus, then 7 to 15 digits, with single spaces allowed between them. */
const PHONE = /^\+[1-9]( ?[0-9]){6,14}$/;

/** apply_hostel's details. A type, not an interface, so it passes as JSON. */
export type HostelDetails = {
  name: string;
  address: string;
  city: string;
  country: string;
  location: Point;
  timezone: string;
  website: string | null;
  contact_email: string;
  contact_phone: string | null;
  applicant_role: string;
};

export type HostelField = keyof HostelDetails;

/** What the form says beside a refused field. Hidden characters keep the rule's own message. */
export const HOSTEL_MESSAGES = {
  name: "Enter the hostel's name, from 2 to 100 characters.",
  address: "Enter the address, from 5 to 200 characters.",
  city: "Enter the city, up to 100 characters.",
  country: "Choose a country.",
  location: "Set where the hostel is.",
  // The pin gives the time zone.
  timezone: "Set where the hostel is.",
  website:
    "Enter the full web address, up to 200 characters, starting with https://.",
  contact_email: "Enter an email address in the format name@example.com.",
  contact_phone:
    "Enter the full number, starting with the country code, like +351.",
  applicant_role: "Enter your role, from 2 to 60 characters.",
} as const satisfies Record<HostelField, string>;

/** What apply_hostel's NOT_ALLOWED means to someone sending the form. */
export const HOSTEL_ALREADY_PENDING =
  "You already have an application waiting for review.";

/** One of my_hostel_applications' results, as far as a page shows it. */
export type HostelApplication = HostelDetails & {
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

/**
 * Checks an application. Gives apply_hostel's details, or what to say beside each field to put
 * right, in the order apply_hostel checks them.
 */
export function checkHostel(
  input: Partial<Record<HostelField, unknown>>,
): { value: HostelDetails } | { messages: Record<string, string> } {
  const messages: Partial<Record<HostelField, string>> = {};
  const refuse = (field: HostelField, rule?: FieldRule) => {
    messages[field] =
      rule === "hidden_characters"
        ? FIELD_RULE_MESSAGES[rule]
        : HOSTEL_MESSAGES[field];
  };
  /** A field's text as stored, or "" once refused. */
  const text = (field: HostelField, rule: TextRule, format?: RegExp) => {
    const verdict = checkRawText(input[field], rule);
    if ("rule" in verdict) {
      refuse(field, verdict.rule);
      return "";
    }
    if (format && verdict.value !== "" && !format.test(verdict.value))
      refuse(field);
    return verdict.value;
  };

  const name = text("name", NAME);
  const address = text("address", ADDRESS);
  const city = text("city", CITY);
  const { country, location, timezone } = input;
  if (!(COUNTRY_CODES as readonly unknown[]).includes(country))
    refuse("country");
  if (!isPoint(location)) refuse("location");
  if (!isTimeZone(timezone)) refuse("timezone");
  const website = text("website", WEBSITE_LENGTH, WEBSITE);
  const contactEmail = text("contact_email", EMAIL_LENGTH, EMAIL);
  const contactPhone = text("contact_phone", PHONE_LENGTH, PHONE);
  const applicantRole = text("applicant_role", APPLICANT_ROLE);

  if (Object.keys(messages).length > 0) return { messages };
  const { lat, lng } = location as Point;
  return {
    value: {
      name,
      address,
      city,
      country: country as string,
      location: { lat, lng },
      timezone: timezone as string,
      website: website || null,
      contact_email: contactEmail,
      contact_phone: contactPhone || null,
      applicant_role: applicantRole,
    },
  };
}
