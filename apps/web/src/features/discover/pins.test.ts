// WEB-UI-23: which activities share a pin, and how much of the map opens round a place.
import { describe, expect, it } from "vitest";
import { sunsetWalk } from "../../../test/activities";
import { boxRound, groupPins } from "./pins";

const at = (title: string, approx_lat: number, approx_lng: number) => ({
  ...sunsetWalk,
  title,
  approx_lat,
  approx_lng,
});
const titles = (groups: ReturnType<typeof groupPins>) =>
  groups.map((group) => group.map(({ title }) => title));

describe("WEB-UI-23 grouping pins", () => {
  const walk = at("Walk", 38.715, -9.1246);
  const quiz = at("Quiz", 38.715, -9.1246);
  // The next cell of the grid that public points are rounded to, about a kilometre east.
  const swim = at("Swim", 38.715, -9.1118);
  const dayTrip = at("Day trip", 38.795, -9.39);

  it("WEB-UI-23 pins that would overlap are one, under the soonest", () => {
    expect(titles(groupPins([walk, dayTrip, swim], 10))).toEqual([
      ["Walk", "Swim"],
      ["Day trip"],
    ]);
  });

  it("WEB-UI-23 zoomed in, each area has its own, and activities in the same one still share it", () => {
    expect(titles(groupPins([walk, swim, quiz], 14))).toEqual([
      ["Walk", "Quiz"],
      ["Swim"],
    ]);
  });

  it("WEB-UI-23 pins side by side across the 180° line are one too", () => {
    const west = at("West of it", -16.85, 179.995);
    const east = at("East of it", -16.85, -179.995);
    expect(titles(groupPins([west, east], 10))).toEqual([
      ["West of it", "East of it"],
    ]);
  });
});

describe("WEB-UI-23 where the map opens", () => {
  it("WEB-UI-23 round the place, as far as the farthest activity", () => {
    const [[west, south], [east, north]] = boxRound({ lat: 60, lng: 10 }, [
      { ...sunsetWalk, distance_m: 2_000 },
      { ...sunsetWalk, distance_m: 11_132 },
    ]);
    expect(south).toBeCloseTo(59.9);
    expect(north).toBeCloseTo(60.1);
    // A degree of longitude is half as long at 60 degrees north.
    expect(west).toBeCloseTo(9.8);
    expect(east).toBeCloseTo(10.2);
  });
});
