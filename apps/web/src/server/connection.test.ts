// @vitest-environment node
// Where Discover starts: roughly where the person's internet connection is, as Vercel says.
import { headers } from "next/headers";
import { describe, expect, it, vi } from "vitest";
import { placeOfConnection } from "./connection";

vi.mock("next/headers", () => ({ headers: vi.fn() }));

const placeGiven = (given: Record<string, string>) => {
  vi.mocked(headers).mockResolvedValue(new Headers(given) as never);
  return placeOfConnection();
};
const saoPaulo = {
  "x-vercel-ip-latitude": "-23.5475",
  "x-vercel-ip-longitude": "-46.6361",
};

describe("WEB-UI-21 placeOfConnection()", () => {
  it("WEB-UI-21 is the city Vercel names, whose name arrives encoded", async () => {
    expect(
      await placeGiven({ ...saoPaulo, "x-vercel-ip-city": "S%C3%A3o%20Paulo" }),
    ).toEqual({
      name: "São Paulo",
      centre: { lat: -23.5475, lng: -46.6361 },
    });
  });

  it("WEB-UI-21 can have no name", async () => {
    expect(await placeGiven(saoPaulo)).toMatchObject({ name: null });
  });

  it("WEB-UI-21 is nowhere when Vercel can't tell, or the app isn't on Vercel", async () => {
    expect(await placeGiven({})).toBeNull();
    expect(await placeGiven({ "x-vercel-ip-country": "PT" })).toBeNull();
  });
});
