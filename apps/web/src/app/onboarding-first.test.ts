// @vitest-environment node
// The pages for someone onboarded send anyone signed out to sign in, and anyone else through
// onboarding first (S07, S08), then back. They read nothing else before then, so no ID check starts
// before the terms are accepted.
import { cookies } from "next/headers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cookieJar,
  fakeNetwork,
  pinTheClock,
  redirectTarget,
  signedIn,
  useSupabaseSettings,
} from "../../test/fake-supabase";
import Discover from "./(app)/page";
import Activity from "./(app)/activities/[id]/page";
import EditActivity from "./(app)/activities/[id]/edit/page";
import CreateActivity from "./(app)/create/page";
import Plans from "./(app)/plans/page";
import RegisterHostel from "./(app)/profile/hostel/apply/page";
import YourProfile from "./(app)/profile/page";
import EditProfile from "./(plain)/profile/edit/page";
import VerifyMyId from "./(plain)/verify/page";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
  headers: vi.fn(async () => new Headers()),
}));
// Its fonts load only under Next's compiler.
vi.mock("@/features/landing/Landing", () => ({ Landing: () => null }));

beforeEach(() => {
  pinTheClock();
  useSupabaseSettings();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const asking = (query: Record<string, string> = {}) => ({
  params: Promise.resolve({}),
  searchParams: Promise.resolve(query),
});

const PAGES: [id: string, path: string, open: () => Promise<unknown>][] = [
  [
    "WEB-UI-25",
    "/activities/a1",
    () => Activity({ ...asking(), params: Promise.resolve({ id: "a1" }) }),
  ],
  [
    "WEB-UI-33",
    "/activities/a1/edit",
    () => EditActivity({ ...asking(), params: Promise.resolve({ id: "a1" }) }),
  ],
  ["WEB-UI-20", "/create", CreateActivity],
  ["WEB-UI-26", "/plans", Plans],
  ["S30", "/profile", YourProfile],
  ["S32", "/profile/edit", EditProfile],
  ["WEB-UI-27", "/profile/hostel/apply", RegisterHostel],
  [
    "WEB-UI-17",
    "/verify?next=%2Fcreate",
    () => VerifyMyId(asking({ next: "/create" })),
  ],
];

it.each(PAGES)(
  "%s sends someone signed out to sign in, then back to %s",
  async (_id, path, open) => {
    vi.mocked(cookies).mockResolvedValue(cookieJar([]) as never);
    const network = fakeNetwork({});
    const sent = await open().then(() => null, redirectTarget);
    expect(sent).toBe(`/sign-in?next=${encodeURIComponent(path)}`);
    expect(network.backendCalls()).toEqual([]);
  },
);

it.each([
  ...PAGES,
  // Signed out, Discover is the landing page.
  [
    "S13",
    "/?categories=outdoors",
    () => Discover(asking({ categories: "outdoors" })),
  ] as const,
])(
  "%s sends someone not yet onboarded to onboarding, then back to %s",
  async (_id, path, open) => {
    const session = await signedIn();
    vi.mocked(cookies).mockResolvedValue(cookieJar([session.cookie]) as never);
    const network = fakeNetwork({
      keys: session.keys,
      rpc: () =>
        Response.json({ verification_status: null, terms_accepted_at: null }),
    });
    const sent = await open().then(() => null, redirectTarget);
    expect(sent).toBe(`/onboarding?next=${encodeURIComponent(path)}`);
    expect(network.backendCalls().map((call) => call.path)).toEqual([
      "/rest/v1/rpc/my_profile",
    ]);
  },
);
