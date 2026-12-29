/** Where someone who isn't signed in is sent: S02. */
export const SIGN_IN_PATH = "/sign-in";
/** S56 "You've been signed out", for someone whose session stopped working. */
export const SIGNED_OUT_PATH = "/signed-out";

const ORIGIN = "https://curio.invalid";

/**
 * A `next` value is used only if it's a path on Curio itself: starting with one "/", and still a
 * path on Curio once the browser has read it. So "//evil.example", "/\evil.example", an absolute
 * address, one hidden behind a tab or newline, and one that only becomes "//…" once "." and ".."
 * are resolved (such as "/.//evil.example") are all refused (WEB-ACT-09). The path returned is
 * the browser's own reading, so checking it again gives the same answer. Anything else is null.
 */
export function safeNextPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  if (value.startsWith("//") || value.startsWith("/\\")) return null;
  const url = URL.parse(value, ORIGIN);
  if (url?.origin !== ORIGIN) return null;
  const path = url.pathname + url.search + url.hash;
  return path.startsWith("//") ? null : path;
}

/** Each page's name, as S56's "You'll go back to …" and S18 say it. Add a page here as it's built. */
const PAGE_NAMES: Record<string, string> = {
  "/": "Discover",
  "/create": "Create activity",
  "/plans": "Your plans",
  "/profile/hostel": "Hostel application",
  "/profile/hostel/apply": "Register a hostel",
  "/verify": "Verify my ID",
};

type PageParams = Record<string, string | string[] | undefined>;

/** The query a page's searchParams hold. */
export function queryOf(params: PageParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    for (const one of [value ?? []].flat()) query.append(key, one);
  return query;
}

/** A page's path with the query its searchParams hold, to come back to through `next`. */
export function pathWithQuery(path: string, params: PageParams): string {
  const text = queryOf(params).toString();
  return text ? `${path}?${text}` : path;
}

/** `path`, with `next` in its query when there's one to come back to. */
export function withNext(path: string, next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path;
}

/** Onboarding's first step, with `next` to come back to afterwards when it's anywhere but Discover. */
export function onboardingPath(next: string | null): string {
  return withNext("/onboarding", next === "/" ? null : next);
}

/** The name of the page at a path checked by safeNextPath(), or null for one without a name. */
export function pageName(path: string): string | null {
  const { pathname } = new URL(path, ORIGIN);
  if (pathname.startsWith("/activities/")) return "the activity";
  return PAGE_NAMES[pathname] ?? null;
}
