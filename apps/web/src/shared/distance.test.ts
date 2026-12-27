import { expect, it } from "vitest";
import { distanceText } from "./distance";

it.each([
  [0, "50 m"],
  [950, "950 m"],
  [963, "950 m"],
  [990, "1 km"],
  [1000, "1 km"],
  [1449, "1.4 km"],
  [9940, "9.9 km"],
  [9960, "10 km"],
  [12340, "12 km"],
])("UT-DIST-01 %i metres is %s", (metres, words) =>
  expect(distanceText(metres)).toBe(words),
);
