import "server-only";
import { headers } from "next/headers";
import type { SearchPlace } from "@/shared/nearby";

/**
 * Roughly where the person's internet connection is, which Vercel works out for every request, or
 * null when it can't, or off Vercel. Discover starts there, so nobody has to say where they are
 * first. It can be another city or country, for a phone that's roaming or on a VPN.
 */
export async function placeOfConnection(): Promise<SearchPlace | null> {
  const given = await headers();
  const lat = given.get("x-vercel-ip-latitude");
  const lng = given.get("x-vercel-ip-longitude");
  if (!lat || !lng) return null;
  const city = given.get("x-vercel-ip-city");
  return {
    name: city && decodeURIComponent(city),
    centre: { lat: Number(lat), lng: Number(lng) },
  };
}
