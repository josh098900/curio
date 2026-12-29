// The profile's input rules, which complete_onboarding and update_profile check again (T18). The
// code lists are copied from T07's private.are_language_codes and private.is_country_code, and a
// test checks they still match.

import { isUuid } from "./activity";
import type { FieldRule } from "./errors";
import { checkText, type TextRule, type TextVerdict } from "./text";

/**
 * The version of the terms of use and privacy notice a person accepts at onboarding, which
 * /terms and /privacy show. private.current_terms_version() holds the same.
 */
export const TERMS_VERSION = "1";

export const DISPLAY_NAME: TextRule = { min: 1, max: 40, refuseHidden: true };
export const BIO: TextRule = { min: 0, max: 300 };
export const MAX_LANGUAGES = 5;
/** The avatars bucket's limit: 2 MB. */
export const PHOTO_MAX_BYTES = 2_097_152;

/**
 * S07's and S08's refusals. S07's name message stands for its empty and too-long rules; hidden
 * characters keep the rule's own.
 */
export const PROFILE_MESSAGES = {
  display_name: "Enter a display name, up to 40 characters.",
  unticked: "Tick both boxes to continue.",
  over_18: "Confirm you're 18 or over.",
  accepts_terms: "Accept the terms and privacy notice.",
  terms_changed: "The terms have changed. Reload the page to read them.",
} as const;

/** S07's refusal of a photo, with the photo's size when too large. */
export function photoMessage(
  rule: "too_large" | "wrong_type",
  size: number,
): string {
  if (rule === "wrong_type")
    return "That file isn't a photo. Choose a JPEG, PNG or WebP up to 2 MB.";
  // Rounded up, so one byte over 2 MB never reads as "2.0 MB".
  const megabytes = Math.ceil((size / 1_048_576) * 10) / 10;
  return `That photo is ${megabytes.toFixed(1)} MB. Choose a JPEG, PNG or WebP up to 2 MB.`;
}

/** The name other people see: 1–40 characters, trimmed, with no hidden characters. */
export function checkDisplayName(raw: unknown): TextVerdict {
  return checkText(typeof raw === "string" ? raw : "", DISPLAY_NAME);
}

/** An optional bio of up to 300 characters; empty is none. */
export function checkBio(
  raw: unknown,
): { value: string | null } | { rule: FieldRule } {
  if (raw === undefined || raw === null) return { value: null };
  if (typeof raw !== "string") return { rule: "invalid" };
  const verdict = checkText(raw, BIO);
  if ("rule" in verdict) return verdict;
  return { value: verdict.value === "" ? null : verdict.value };
}

/** An optional ISO 3166-1 alpha-2 code; empty is none. */
export function checkCountry(
  raw: unknown,
): { value: string | null } | { rule: FieldRule } {
  if (raw === undefined || raw === null || raw === "") return { value: null };
  return typeof raw === "string" && COUNTRY_CODES.includes(raw)
    ? { value: raw }
    : { rule: "invalid" };
}

/** Up to 5 ISO 639-1 codes. A code given twice is kept once (UT-VAL-16). */
export function checkLanguages(
  raw: unknown,
): { value: string[] } | { rule: FieldRule } {
  if (raw === undefined || raw === null) return { value: [] };
  if (!Array.isArray(raw)) return { rule: "invalid" };
  // The count first, then the codes, as update_profile checks them.
  const codes = [...new Set(raw)];
  if (codes.length > MAX_LANGUAGES) return { rule: "too_long" };
  if (!codes.every((code) => LANGUAGE_CODES.includes(code)))
    return { rule: "invalid" };
  return { value: codes };
}

export type PhotoType = "image/jpeg" | "image/png" | "image/webp";

/**
 * A photo, judged by its size, then by its first 12 bytes, never its name or the type the browser
 * claims (UT-VAL-17): JPEG, PNG or WebP, up to 2 MB. One that's too large isn't read.
 */
export async function checkPhoto(
  photo: Blob,
): Promise<{ type: PhotoType } | { rule: "too_large" | "wrong_type" }> {
  if (photo.size > PHOTO_MAX_BYTES) return { rule: "too_large" };
  const head = new Uint8Array(await photo.slice(0, 12).arrayBuffer());
  const starts = (bytes: number[], at = 0) =>
    bytes.every((byte, i) => head[at + i] === byte);
  if (starts([0xff, 0xd8, 0xff])) return { type: "image/jpeg" };
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { type: "image/png" };
  // "RIFF", four bytes of length, then "WEBP".
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8))
    return { type: "image/webp" };
  return { rule: "wrong_type" };
}

/**
 * Each person's two photo names in the avatars bucket, `<id>/avatar` and `<id>/avatar-2`. A new
 * photo goes into the one that isn't current, and saving the profile makes it current, so a save
 * that fails leaves the old photo showing.
 */
const PHOTO_NAMES: readonly string[] = ["avatar", "avatar-2"];

/** Whether something is a photo's path: someone's id, then one of their two names. */
export function isPhotoPath(path: unknown): path is string {
  if (typeof path !== "string") return false;
  const [owner, name, ...rest] = path.split("/");
  return isUuid(owner) && PHOTO_NAMES.includes(name) && rest.length === 0;
}

/** Where a new photo goes: whichever of the person's two names isn't their current photo. */
export function nextPhotoPath(userId: string, current: string | null): string {
  return current === `${userId}/avatar`
    ? `${userId}/avatar-2`
    : `${userId}/avatar`;
}

export const LANGUAGE_CODES: readonly string[] = [
  "aa",
  "ab",
  "ae",
  "af",
  "ak",
  "am",
  "an",
  "ar",
  "as",
  "av",
  "ay",
  "az",
  "ba",
  "be",
  "bg",
  "bi",
  "bm",
  "bn",
  "bo",
  "br",
  "bs",
  "ca",
  "ce",
  "ch",
  "co",
  "cr",
  "cs",
  "cu",
  "cv",
  "cy",
  "da",
  "de",
  "dv",
  "dz",
  "ee",
  "el",
  "en",
  "eo",
  "es",
  "et",
  "eu",
  "fa",
  "ff",
  "fi",
  "fj",
  "fo",
  "fr",
  "fy",
  "ga",
  "gd",
  "gl",
  "gn",
  "gu",
  "gv",
  "ha",
  "he",
  "hi",
  "ho",
  "hr",
  "ht",
  "hu",
  "hy",
  "hz",
  "ia",
  "id",
  "ie",
  "ig",
  "ii",
  "ik",
  "io",
  "is",
  "it",
  "iu",
  "ja",
  "jv",
  "ka",
  "kg",
  "ki",
  "kj",
  "kk",
  "kl",
  "km",
  "kn",
  "ko",
  "kr",
  "ks",
  "ku",
  "kv",
  "kw",
  "ky",
  "la",
  "lb",
  "lg",
  "li",
  "ln",
  "lo",
  "lt",
  "lu",
  "lv",
  "mg",
  "mh",
  "mi",
  "mk",
  "ml",
  "mn",
  "mr",
  "ms",
  "mt",
  "my",
  "na",
  "nb",
  "nd",
  "ne",
  "ng",
  "nl",
  "nn",
  "no",
  "nr",
  "nv",
  "ny",
  "oc",
  "oj",
  "om",
  "or",
  "os",
  "pa",
  "pi",
  "pl",
  "ps",
  "pt",
  "qu",
  "rm",
  "rn",
  "ro",
  "ru",
  "rw",
  "sa",
  "sc",
  "sd",
  "se",
  "sg",
  "si",
  "sk",
  "sl",
  "sm",
  "sn",
  "so",
  "sq",
  "sr",
  "ss",
  "st",
  "su",
  "sv",
  "sw",
  "ta",
  "te",
  "tg",
  "th",
  "ti",
  "tk",
  "tl",
  "tn",
  "to",
  "tr",
  "ts",
  "tt",
  "tw",
  "ty",
  "ug",
  "uk",
  "ur",
  "uz",
  "ve",
  "vi",
  "vo",
  "wa",
  "wo",
  "xh",
  "yi",
  "yo",
  "za",
  "zh",
  "zu",
];

export const COUNTRY_CODES: readonly string[] = [
  "AD",
  "AE",
  "AF",
  "AG",
  "AI",
  "AL",
  "AM",
  "AO",
  "AQ",
  "AR",
  "AS",
  "AT",
  "AU",
  "AW",
  "AX",
  "AZ",
  "BA",
  "BB",
  "BD",
  "BE",
  "BF",
  "BG",
  "BH",
  "BI",
  "BJ",
  "BL",
  "BM",
  "BN",
  "BO",
  "BQ",
  "BR",
  "BS",
  "BT",
  "BV",
  "BW",
  "BY",
  "BZ",
  "CA",
  "CC",
  "CD",
  "CF",
  "CG",
  "CH",
  "CI",
  "CK",
  "CL",
  "CM",
  "CN",
  "CO",
  "CR",
  "CU",
  "CV",
  "CW",
  "CX",
  "CY",
  "CZ",
  "DE",
  "DJ",
  "DK",
  "DM",
  "DO",
  "DZ",
  "EC",
  "EE",
  "EG",
  "EH",
  "ER",
  "ES",
  "ET",
  "FI",
  "FJ",
  "FK",
  "FM",
  "FO",
  "FR",
  "GA",
  "GB",
  "GD",
  "GE",
  "GF",
  "GG",
  "GH",
  "GI",
  "GL",
  "GM",
  "GN",
  "GP",
  "GQ",
  "GR",
  "GS",
  "GT",
  "GU",
  "GW",
  "GY",
  "HK",
  "HM",
  "HN",
  "HR",
  "HT",
  "HU",
  "ID",
  "IE",
  "IL",
  "IM",
  "IN",
  "IO",
  "IQ",
  "IR",
  "IS",
  "IT",
  "JE",
  "JM",
  "JO",
  "JP",
  "KE",
  "KG",
  "KH",
  "KI",
  "KM",
  "KN",
  "KP",
  "KR",
  "KW",
  "KY",
  "KZ",
  "LA",
  "LB",
  "LC",
  "LI",
  "LK",
  "LR",
  "LS",
  "LT",
  "LU",
  "LV",
  "LY",
  "MA",
  "MC",
  "MD",
  "ME",
  "MF",
  "MG",
  "MH",
  "MK",
  "ML",
  "MM",
  "MN",
  "MO",
  "MP",
  "MQ",
  "MR",
  "MS",
  "MT",
  "MU",
  "MV",
  "MW",
  "MX",
  "MY",
  "MZ",
  "NA",
  "NC",
  "NE",
  "NF",
  "NG",
  "NI",
  "NL",
  "NO",
  "NP",
  "NR",
  "NU",
  "NZ",
  "OM",
  "PA",
  "PE",
  "PF",
  "PG",
  "PH",
  "PK",
  "PL",
  "PM",
  "PN",
  "PR",
  "PS",
  "PT",
  "PW",
  "PY",
  "QA",
  "RE",
  "RO",
  "RS",
  "RU",
  "RW",
  "SA",
  "SB",
  "SC",
  "SD",
  "SE",
  "SG",
  "SH",
  "SI",
  "SJ",
  "SK",
  "SL",
  "SM",
  "SN",
  "SO",
  "SR",
  "SS",
  "ST",
  "SV",
  "SX",
  "SY",
  "SZ",
  "TC",
  "TD",
  "TF",
  "TG",
  "TH",
  "TJ",
  "TK",
  "TL",
  "TM",
  "TN",
  "TO",
  "TR",
  "TT",
  "TV",
  "TW",
  "TZ",
  "UA",
  "UG",
  "UM",
  "US",
  "UY",
  "UZ",
  "VA",
  "VC",
  "VE",
  "VG",
  "VI",
  "VN",
  "VU",
  "WF",
  "WS",
  "YE",
  "YT",
  "ZA",
  "ZM",
  "ZW",
];
