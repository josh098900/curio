// What's on for the journeys: activities published somewhere no other journey looks.
import { expect, type Browser, type Page } from "@playwright/test";
import type { Point } from "@curio/contracts";
import type { Category } from "@/shared/categories";
import { sessionOf, supabase } from "./support";
import { becomeVerified } from "./verified";

const HOUR = 60 * 60 * 1000;

/**
 * Somewhere far south, in a band most of the way round the world: Discover looks 25 km out, so in a
 * smaller area one journey would now and then find another's activities. Always to three decimal
 * places, as the page rounds a location, so it can be looked for as it's written.
 */
export function quietSpot(): Point {
  const within = (degrees: number, from: number) =>
    Number(
      (from + Math.floor(Math.random() * degrees * 100) / 100 + 0.005).toFixed(
        3,
      ),
    );
  return { lat: within(10, -50), lng: within(340, -170) };
}

type Plan = {
  title: string;
  at: Point;
  category?: Category;
  /** The first starts two hours from now and each of the others an hour later, unless this says. */
  inHours?: number;
  /** For how many besides the host. */
  spaces?: number;
  /** For the people going. */
  note?: string;
};

/** Calls one of the database's functions as the person signed in on a page. Gives its answer. */
export async function callAs(page: Page, name: string, body: object = {}) {
  const { accessToken } = await sessionOf(page);
  const response = await fetch(`${supabase.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: supabase.key,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const answer = await response.text();
  expect(response.ok, answer).toBe(true);
  return answer && JSON.parse(answer);
}

/**
 * Publishes activities as someone new who has passed the ID check. Gives the activities' ids, and
 * the host's session, for a journey that looks at one as its host.
 */
export async function publish(browser: Browser, activities: Plan[]) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await becomeVerified(page);
  const ids: string[] = [];
  // Reykjavik's clocks are always on UTC, so the times need no working out.
  const hoursOn = (hours: number) =>
    new Date(Date.now() + hours * HOUR)
      .toISOString()
      .replace(/\.\d+Z$/, "+00:00");
  for (const [
    position,
    {
      title,
      at,
      category = "outdoors",
      inHours = position + 2,
      spaces = 6,
      note = null,
    },
  ] of activities.entries()) {
    const id = crypto.randomUUID();
    await callAs(page, "create_activity", {
      id,
      details: {
        title,
        description: null,
        category,
        timezone: "Atlantic/Reykjavik",
        starts_at: hoursOn(inHours),
        ends_at: hoursOn(inHours + 1),
        area_label: "The old harbour",
        max_participants: spaces,
      },
      meeting_point: at,
      meeting_note: note,
      hostel_id: null,
    });
    ids.push(id);
  }
  const host = await context.storageState();
  await context.close();
  return { ids, host };
}

/** The headers Vercel adds, saying a connection is from Reykjavík at this point. */
export const connectionAt = ({ lat, lng }: Point) => ({
  "x-vercel-ip-latitude": String(lat),
  "x-vercel-ip-longitude": String(lng),
  "x-vercel-ip-city": "Reykjav%C3%ADk",
});
