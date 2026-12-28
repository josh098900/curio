// WEB-UI-24: Discover's filters as its address has them. Anyone can write an address, so whatever
// isn't a filter is ignored.
import { describe, expect, it } from "vitest";
import { countFilters, NO_FILTERS, readFilters, writeFilters } from "./filters";

const read = (address: string) => readFilters(new URLSearchParams(address));

describe("WEB-UI-24 the filters in an address", () => {
  it.each([
    [
      "when=today&category=outdoors&category=chilled&within=10&host=hostel",
      {
        when: "today",
        categories: ["outdoors", "chilled"],
        distanceKm: 10,
        host: "hostel",
      },
      4,
    ],
    [
      "from=2027-01-12&to=2027-01-15",
      { when: "dates", from: "2027-01-12", to: "2027-01-15" },
      1,
    ],
    ["from=2027-01-12", { when: "dates", from: "2027-01-12" }, 1],
    ["to=2027-01-15", { when: "dates", to: "2027-01-15" }, 1],
    ["", {}, 0],
  ])("WEB-UI-24 %s reads as it was written", (address, expected, count) => {
    const filters = read(address);
    expect(filters).toEqual({ ...NO_FILTERS, ...expected });
    expect(writeFilters(filters)).toBe(address);
    expect(countFilters(filters)).toBe(count);
  });

  it.each([
    ["words that aren't filters", "when=never&category=naps&host=toString"],
    ["a distance it doesn't offer", "within=51"],
    ["dates that aren't dates", "from=tomorrow&to=2027-02-30"],
    ["years the database refuses", "from=0000-01-01&to=%2B010000-01-01"],
    ["a year before the first", "from=-000001-01-01"],
    ["the distance it looks anyway", "within=25"],
    ["Discover's view", "view=map"],
  ])("WEB-UI-24 ignores %s", (_, address) => {
    expect(read(address)).toEqual(NO_FILTERS);
  });

  it("WEB-UI-24 the same filters are always the same words", () => {
    const written =
      "from=2027-01-12&to=2027-01-15&category=food&category=chilled";
    expect(
      writeFilters(
        read("category=chilled&to=2027-01-12&category=food&from=2027-01-15"),
      ),
    ).toBe(written);
  });
});
