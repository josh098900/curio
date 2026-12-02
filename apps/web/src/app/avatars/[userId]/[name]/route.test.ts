// @vitest-environment node
// /avatars/<id>/<name>: a profile photo, read with the viewer's own session, so Storage's rules decide
// who sees it (DB-RLS-35 and DB-RLS-36 test those rules), and only ever served as an image.
import { cookies } from "next/headers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  signedIn,
  useSupabaseSettings,
} from "../../../../../test/fake-supabase";
import { GET } from "./route";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));

const HAL = "c0000000-0000-4000-8000-000000000005";

async function view(
  userId: string,
  routes: Parameters<typeof fakeNetwork>[0] = {},
  { signedOut = false, name = "avatar" } = {},
) {
  const session = await signedIn();
  vi.mocked(cookies).mockResolvedValue(
    cookieJar(signedOut ? [] : [session.cookie]) as never,
  );
  const network = fakeNetwork({ keys: session.keys, ...routes });
  const response = await GET(
    new Request(`https://curio.example/avatars/${userId}/${name}`),
    { params: Promise.resolve({ userId, name }) },
  );
  return { response, network };
}

const stored = (bytes: number[], type: string) => () =>
  new Response(new Uint8Array(bytes), { headers: { "Content-Type": type } });
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];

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

describe("/avatars/<id>/<name>", () => {
  it("serves a photo the viewer may see, kept private to them and checked on every view", async () => {
    const { response, network } = await view(HAL, {
      storage: stored(JPEG, "image/jpeg"),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const [call] = network.backendCalls();
    expect(call.path).toContain(`/avatars/${HAL}/avatar`);
    // With the viewer's own token, so Storage's rules apply to them.
    expect(call.authorization).toMatch(/^Bearer /);
  });

  it("a photo Storage won't show, or none at all, is not found", async () => {
    const { response } = await view(HAL, {
      storage: () =>
        Response.json(
          {
            statusCode: "404",
            error: "not_found",
            message: "Object not found",
          },
          { status: 400 },
        ),
    });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("is not found for someone signed out, without asking Storage", async () => {
    const { response, network } = await view(HAL, {}, { signedOut: true });
    expect(response.status).toBe(404);
    expect(network.backendCalls()).toEqual([]);
  });

  it("is not found for anything but a user id, without asking Storage", async () => {
    const { response, network } = await view("../hostels/logo");
    expect(response.status).toBe(404);
    expect(network.calls).toEqual([]);
  });

  it("reads either of the person's two photo names, and nothing else in their folder", async () => {
    const second = await view(
      HAL,
      { storage: stored(JPEG, "image/jpeg") },
      { name: "avatar-2" },
    );
    expect(second.response.status).toBe(200);
    expect(second.network.backendCalls()[0].path).toContain(
      `/avatars/${HAL}/avatar-2`,
    );
    for (const name of ["avatar-3", "..", "avatar.jpg"]) {
      const { response, network } = await view(HAL, {}, { name });
      expect(response.status).toBe(404);
      expect(network.calls).toEqual([]);
    }
  });

  it("judges the file by its bytes, never serving one that isn't a photo, whatever Storage was told", async () => {
    const page = [...new TextEncoder().encode("<html><script>")];
    const { response } = await view(HAL, {
      storage: stored(page, "image/jpeg"),
    });
    expect(response.status).toBe(404);
  });

  it("serves a photo as the type its bytes show", async () => {
    const { response } = await view(HAL, {
      storage: stored(JPEG, "image/png"),
    });
    expect(response.headers.get("content-type")).toBe("image/jpeg");
  });
});
