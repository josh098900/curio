// The profile's input rules, which both clients run before complete_onboarding and update_profile
// check them again (UT-VAL-01, 02, 16 and 17).
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELD_RULE_MESSAGES } from "./errors";
import {
  checkBio,
  checkCountry,
  checkDisplayName,
  checkLanguages,
  checkPhoto,
  COUNTRY_CODES,
  LANGUAGE_CODES,
  isPhotoPath,
  nextPhotoPath,
  PHOTO_MAX_BYTES,
  photoMessage,
  TERMS_VERSION,
} from "./profile";

describe("UT-VAL-01 and UT-VAL-02 display names", () => {
  it.each(["A", "a".repeat(40), "  Ana  ", `  ${"a".repeat(40)}  `])(
    "UT-VAL-01 %j, 1 or 40 characters after trimming, is accepted",
    (name) => {
      expect(checkDisplayName(name)).toEqual({ value: name.trim() });
    },
  );

  it.each([
    ["", "required"],
    ["   ", "required"],
    ["a".repeat(41), "too_long"],
    [undefined, "required"],
  ] as const)("UT-VAL-02 %j is refused with a field message", (name, rule) => {
    expect(checkDisplayName(name)).toEqual({ rule });
    expect(FIELD_RULE_MESSAGES[rule]).toBeTruthy();
  });
});

describe("UT-VAL-16 languages", () => {
  it("UT-VAL-16 five codes are accepted", () => {
    const five = ["en", "pt", "es", "fr", "de"];
    expect(checkLanguages(five)).toEqual({ value: five });
  });

  it("UT-VAL-16 six codes, or an unknown one, are refused", () => {
    expect(checkLanguages(["en", "pt", "es", "fr", "de", "it"])).toEqual({
      rule: "too_long",
    });
    expect(checkLanguages(["en", "xx"])).toEqual({ rule: "invalid" });
    expect(checkLanguages("en")).toEqual({ rule: "invalid" });
  });

  it("UT-VAL-16 a code given twice is kept once", () => {
    expect(checkLanguages(["en", "pt", "en"])).toEqual({ value: ["en", "pt"] });
  });
});

describe("UT-VAL-17 photos", () => {
  const JPEG = [0xff, 0xd8, 0xff, 0xe0];
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
  /** A file that starts with these bytes, padded to `size`. */
  const file = (bytes: number[] | Uint8Array, size = 1000) =>
    new Blob([
      Uint8Array.from(bytes),
      new Uint8Array(Math.max(0, size - bytes.length)),
    ]);

  it("UT-VAL-17 a JPEG of exactly 2 MB is accepted, and one byte more isn't", async () => {
    expect(await checkPhoto(file(JPEG, PHOTO_MAX_BYTES))).toEqual({
      type: "image/jpeg",
    });
    expect(await checkPhoto(file(JPEG, PHOTO_MAX_BYTES + 1))).toEqual({
      rule: "too_large",
    });
  });

  it("UT-VAL-17 PNG and WebP are accepted, judged by their contents", async () => {
    expect(await checkPhoto(file(PNG))).toEqual({ type: "image/png" });
    expect(await checkPhoto(file(WEBP))).toEqual({ type: "image/webp" });
  });

  it("UT-VAL-17 a refusal says how large the photo is, never rounding down to 2 MB", () => {
    expect(photoMessage("too_large", PHOTO_MAX_BYTES + 1)).toBe(
      "That photo is 2.1 MB. Choose a JPEG, PNG or WebP up to 2 MB.",
    );
    expect(photoMessage("too_large", 4.6 * 1_048_576)).toMatch(
      /^That photo is 4\.6 MB\./,
    );
  });

  it("UT-VAL-17 a GIF, or a text file named .png, is refused", async () => {
    const gif = file([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
    const text = file(new TextEncoder().encode("not a photo at all"));
    expect(await checkPhoto(gif)).toEqual({ rule: "wrong_type" });
    expect(await checkPhoto(text)).toEqual({ rule: "wrong_type" });
  });

  it("a new photo goes into whichever of the person's two names isn't current", () => {
    const id = "c0000000-0000-4000-8000-000000000002";
    expect(nextPhotoPath(id, null)).toBe(`${id}/avatar`);
    expect(nextPhotoPath(id, `${id}/avatar`)).toBe(`${id}/avatar-2`);
    expect(nextPhotoPath(id, `${id}/avatar-2`)).toBe(`${id}/avatar`);
  });

  it("knows a photo's path from anything else", () => {
    const id = "c0000000-0000-4000-8000-000000000002";
    expect(isPhotoPath(`${id}/avatar`)).toBe(true);
    expect(isPhotoPath(`${id}/avatar-2`)).toBe(true);
    for (const other of [
      null,
      "avatar",
      `${id}/avatar-3`,
      `${id}/avatar/avatar`,
      "someone/avatar",
      `${id}/avatar\u0000`,
    ])
      expect(isPhotoPath(other), JSON.stringify(other)).toBe(false);
  });
});

describe("the optional fields", () => {
  it("a bio of up to 300 characters is kept, and empty is none", () => {
    expect(checkBio("a".repeat(300))).toEqual({ value: "a".repeat(300) });
    expect(checkBio("a".repeat(301))).toEqual({ rule: "too_long" });
    expect(checkBio("  ")).toEqual({ value: null });
  });

  it("a country must be an ISO code, and empty is none", () => {
    expect(checkCountry("PT")).toEqual({ value: "PT" });
    expect(checkCountry("")).toEqual({ value: null });
    expect(checkCountry("XK")).toEqual({ rule: "invalid" });
    expect(checkCountry("pt")).toEqual({ rule: "invalid" });
  });
});

describe("the database's lists", () => {
  // T07's migration holds the lists the database checks: the package must refuse exactly what
  // the database refuses.
  const schema = readFileSync(
    new URL(
      "../../../supabase/migrations/20261114011310_schema.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const codesIn = (fn: string) => {
    const start = schema.indexOf(`create function private.${fn}`);
    const body = schema.slice(start, schema.indexOf("end;", start));
    return [...body.matchAll(/'([A-Za-z]{2})'/g)].map((match) => match[1]);
  };

  it("the language and country codes are the database's", () => {
    expect(LANGUAGE_CODES).toEqual(codesIn("are_language_codes"));
    expect(COUNTRY_CODES).toEqual(codesIn("is_country_code"));
  });

  it("the terms version is the one complete_onboarding accepts", () => {
    // The latest migration to define private.current_terms_version() holds the current one.
    const folder = new URL("../../../supabase/migrations/", import.meta.url);
    const versions = readdirSync(folder)
      .sort()
      .flatMap((file) => [
        ...readFileSync(new URL(file, folder), "utf8").matchAll(
          /function private\.current_terms_version\(\)[\s\S]*?select '([^']+)'/g,
        ),
      ])
      .map((match) => match[1]);
    expect(versions.at(-1)).toBe(TERMS_VERSION);
  });
});
