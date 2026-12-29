// The grid that gives each activity its public point (UT-LOC-01, UT-LOC-02), held to the same
// points as the database's private.snap_to_grid(), which create_activity stores (UT-LOC-04).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { Json, Tables } from "./database.types";
import { snapToGrid } from "./location";
import type { ActivitySummary, NearbyActivity, Plan } from "./public-activity";

// The points create_activity.test.sql checks the database's grid against, and the digest of every
// row's cell count it checks there.
const databaseTest = readFileSync(
  new URL("../../../supabase/tests/create_activity.test.sql", import.meta.url),
  "utf8",
);
const pointsTable = databaseTest.slice(
  databaseTest.indexOf("-- grid points start"),
  databaseTest.indexOf("-- grid points end"),
);
const NUMBER = "(-?[0-9.e-]+)";
const databasePoints = [
  ...pointsTable.matchAll(
    new RegExp(`\\(${NUMBER}, ${NUMBER}, ${NUMBER}, ${NUMBER}\\)`, "g"),
  ),
].map((match) => match.slice(1).map(Number));
const databaseDigest = /md5\([\s\S]*?'([0-9a-f]{32})'/.exec(databaseTest)?.[1];

describe("UT-LOC-01 one cell, one public point", () => {
  it("UT-LOC-01 two exact points in the same cell get the same public point, every time", () => {
    const first = snapToGrid({ lat: 38.7114, lng: -9.13 });
    const second = snapToGrid({ lat: 38.7119, lng: -9.1299 });
    expect(second).toEqual(first);
    expect(snapToGrid({ lat: 38.7114, lng: -9.13 })).toEqual(first);
  });

  it("UT-LOC-01 the public point is the middle of the cell, never the exact point", () => {
    expect(snapToGrid({ lat: 38.7114, lng: -9.13 })).toEqual({
      lat: 38.715,
      lng: -9.125280358859328,
    });
  });
});

describe("UT-LOC-02 cell edges", () => {
  it("UT-LOC-02 latitudes either side of zero fall in rows of the same height, each its own", () => {
    expect(snapToGrid({ lat: -0.0101, lng: 10 }).lat).toBe(-0.015);
    expect(snapToGrid({ lat: -0.0099, lng: 10 }).lat).toBe(-0.005);
    expect(snapToGrid({ lat: -0.0001, lng: 10 }).lat).toBe(-0.005);
    expect(snapToGrid({ lat: 0, lng: 10 }).lat).toBe(0.005);
    expect(snapToGrid({ lat: 0.0099, lng: 10 }).lat).toBe(0.005);
    expect(snapToGrid({ lat: 0.0101, lng: 10 }).lat).toBe(0.015);
  });

  it("UT-LOC-02 longitudes either side of a cell edge, south and west of zero, fall in their own cells", () => {
    // A cell edge in the row holding Buenos Aires.
    const edge = -58.38412473423104;
    const west = snapToGrid({ lat: -34.6037, lng: edge - 1e-7 });
    const east = snapToGrid({ lat: -34.6037, lng: edge + 1e-7 });
    expect(west.lng).toBeLessThan(edge);
    expect(east.lng).toBeGreaterThan(edge);
    expect(west.lat).toBe(east.lat);
  });

  it("UT-LOC-02 the poles and the 180th meridian stay on the map", () => {
    for (const lat of [-90, 90])
      for (const lng of [-180, 180]) {
        const point = snapToGrid({ lat, lng });
        expect(Math.abs(point.lat)).toBeLessThan(90);
        expect(Math.abs(point.lng)).toBeLessThan(180);
      }
  });

  it("UT-LOC-02 a cell is about 1.1 km wide at any latitude, not narrowing towards the poles", () => {
    const metresPerDegree = 111_195;
    for (const lat of [0.004, 38.7114, 51.5, 69.65, 85]) {
      // The first cell's middle is half a cell east of 180 west.
      const first = snapToGrid({ lat, lng: -180 });
      const width =
        2 *
        (first.lng + 180) *
        metresPerDegree *
        Math.cos(first.lat * (Math.PI / 180));
      expect(width).toBeGreaterThan(1100);
      expect(width).toBeLessThan(1150);
    }
  });
});

type NamedForAPlace =
  `${string}${"lat" | "lng" | "location" | "point" | "note"}`;

/** The fields that could hold a place: named for one, or of a type that could hold anything. */
type PlaceFields<Row> = {
  [Field in keyof Row]: Field extends NamedForAPlace
    ? Field
    : Json extends Row[Field]
      ? Field
      : never;
}[keyof Row];

// Checked by the type check, not when the tests run.
describe("UT-LOC-03 the public activity types", () => {
  it("UT-LOC-03 hold no place but the public point", () => {
    expectTypeOf<PlaceFields<ActivitySummary>>().toEqualTypeOf<never>();
    expectTypeOf<PlaceFields<NearbyActivity>>().toEqualTypeOf<
      "approx_lat" | "approx_lng"
    >();
    expectTypeOf<
      PlaceFields<Tables<"activities">>
    >().toEqualTypeOf<"approx_location">();
    expectTypeOf<PlaceFields<Plan>>().toEqualTypeOf<never>();
  });

  it("UT-LOC-03 unlike the exact meeting point's own", () => {
    expectTypeOf<PlaceFields<Tables<"activity_locations">>>().toEqualTypeOf<
      "location" | "meeting_note"
    >();
  });
});

describe("UT-LOC-04 the database's grid", () => {
  it("UT-LOC-04 gives every point in create_activity.test.sql the public point the database gives it", () => {
    expect(databasePoints.length).toBeGreaterThanOrEqual(20);
    for (const [lng, lat, publicLng, publicLat] of databasePoints)
      expect(snapToGrid({ lat, lng })).toEqual({
        lat: publicLat,
        lng: publicLng,
      });
  });

  it("UT-LOC-04 gives every row the number of cells the database gives it", () => {
    const counts: string[] = [];
    for (let row = -9000; row < 9000; row++) {
      const { lng } = snapToGrid({ lat: (row + 0.5) / 100, lng: -180 });
      counts.push(String(Math.round(180 / (lng + 180))));
    }
    expect(createHash("md5").update(counts.join(",")).digest("hex")).toBe(
      databaseDigest,
    );
  });
});
