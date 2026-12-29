// @vitest-environment node
// The profile's actions against a fake Supabase: what each sends, and each refusal before it's
// sent (T18). every-action.test.ts checks their session and input handling (WEB-ACT-01, 02, 04).
import { PHOTO_MAX_BYTES } from "@curio/contracts";
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  redirectTarget,
  signedIn,
  USER_ID,
  useSupabaseSettings,
} from "../../../test/fake-supabase";
import { completeOnboarding, saveProfile, uploadPhoto } from "./actions";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

async function runSignedIn(
  serverAction: (input?: unknown) => Promise<unknown>,
  input: unknown,
  routes: Parameters<typeof fakeNetwork>[0] = {},
) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
  const network = fakeNetwork({ keys: session.keys, ...routes });
  try {
    return { result: await serverAction(input), network };
  } catch (error) {
    const redirect = redirectTarget(error);
    if (redirect === null) throw error;
    return { redirect, network };
  }
}

/** Form data holding a photo of these bytes, named as the browser names it, and the current one. */
function photoForm(bytes: Uint8Array, current?: string) {
  const form = new FormData();
  form.set("photo", new Blob([bytes as BlobPart]), "avatar.png");
  if (current) form.set("current", current);
  return form;
}
const JPEG = [0xff, 0xd8, 0xff, 0xe0];

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("uploadPhoto", () => {
  it("stores a JPEG in the caller's name that isn't current, as the form names the current one", async () => {
    const { result, network } = await runSignedIn(
      uploadPhoto,
      photoForm(Uint8Array.from([...JPEG, 1, 2, 3]), `${USER_ID}/avatar`),
    );
    expect(result).toEqual({ ok: true, data: { path: `${USER_ID}/avatar-2` } });
    const [call] = network.backendCalls();
    expect(call.path).toBe(`/storage/v1/object/avatars/${USER_ID}/avatar-2`);
  });

  it("never writes outside the caller's own two names, whatever the form calls the current photo", async () => {
    const { network } = await runSignedIn(
      uploadPhoto,
      photoForm(
        Uint8Array.from(JPEG),
        "c0000000-0000-4000-8000-000000000005/avatar",
      ),
    );
    expect(network.backendCalls()[0].path).toBe(
      `/storage/v1/object/avatars/${USER_ID}/avatar`,
    );
  });

  it.each([
    ["a GIF named .png", Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])],
    [
      "a JPEG of 2 MB and one byte",
      Uint8Array.from({ length: PHOTO_MAX_BYTES + 1 }, (_, i) => JPEG[i] ?? 0),
    ],
  ])(
    "UT-VAL-17 %s is refused by its contents before Storage",
    async (_, bytes) => {
      const { result, network } = await runSignedIn(
        uploadPhoto,
        photoForm(bytes),
      );
      expect(result).toMatchObject({
        ok: false,
        code: "INVALID_INPUT",
        fields: { photo: "Check this" },
      });
      expect(network.backendCalls()).toEqual([]);
    },
  );
});

describe("saveProfile", () => {
  it("sends update_profile the fields a person writes, and nothing else", async () => {
    const { result, network } = await runSignedIn(saveProfile, {
      displayName: "  Ana ",
      bio: "",
      homeCountry: "PT",
      languages: ["pt", "en", "pt"],
      avatarPath: `${USER_ID}/avatar`,
      role: "admin",
    });
    expect(result).toEqual({ ok: true, data: undefined });
    const [call] = network.backendCalls();
    expect(call.path).toBe("/rest/v1/rpc/update_profile");
    expect(JSON.parse(call.body)).toEqual({
      display_name: "Ana",
      bio: null,
      home_country: "PT",
      languages: ["pt", "en"],
      avatar_path: `${USER_ID}/avatar`,
    });
  });

  it("WEB-ACT-04 a photo that isn't one of anyone's two is refused before the database", async () => {
    const { result, network } = await runSignedIn(saveProfile, {
      displayName: "Ana",
      languages: [],
      avatarPath: `${USER_ID}/avatar\u0000`,
    });
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fields: { avatar_path: "Check this" },
    });
    expect(network.backendCalls()).toEqual([]);
  });
});

describe("completeOnboarding", () => {
  it("WEB-ACT-04 a box left unticked is refused before the database", async () => {
    const { result, network } = await runSignedIn(completeOnboarding, {
      displayName: "Ana",
      over18: true,
      acceptsTerms: false,
      termsVersion: "1",
    });
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fields: { accepts_terms: "Enter this" },
    });
    expect(network.backendCalls()).toEqual([]);
  });

  it.each(["0", "\u0000"])(
    "WEB-ACT-04 terms version %j is refused before the database",
    async (termsVersion) => {
      const { result, network } = await runSignedIn(completeOnboarding, {
        displayName: "Ana",
        over18: true,
        acceptsTerms: true,
        termsVersion,
      });
      expect(result).toMatchObject({
        ok: false,
        code: "INVALID_INPUT",
        fields: { terms_version: "Check this" },
      });
      expect(network.backendCalls()).toEqual([]);
    },
  );

  it.each([
    [null, "/"],
    ["/plans", "/plans"],
    ["//evil.example", "/"],
  ])(
    "WEB-ACT-09 onboarded, with next %j, the person goes on to %s",
    async (next, target) => {
      const { redirect, network } = await runSignedIn(completeOnboarding, {
        displayName: "Ana",
        over18: true,
        acceptsTerms: true,
        termsVersion: "1",
        next,
      });
      expect(redirect).toBe(target);
      expect(JSON.parse(network.backendCalls()[0].body)).toEqual({
        display_name: "Ana",
        over_18: true,
        accepts_terms: true,
        terms_version: "1",
      });
    },
  );
});
