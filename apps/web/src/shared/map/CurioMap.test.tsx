// The map's own part: it asks before Mapbox keeps anything in the browser, can't be used until it has
// loaded, says when it can't load, and goes on filling its box.
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  failMap,
  loadMap,
  loseATile,
  standInForTheBrowser,
  theMap,
} from "../../../test/fake-map";
import { agree } from "./agreement";
import { CurioMap } from "./CurioMap";

vi.mock("@vis.gl/react-mapbox", async () =>
  (await import("../../../test/fake-map")).fakeMapbox(),
);

const onReady = vi.fn();
let browser: ReturnType<typeof standInForTheBrowser>;

beforeEach(() => {
  browser = standInForTheBrowser();
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const onFail = vi.fn();
const show = () =>
  render(
    <CurioMap
      onReady={onReady}
      onFail={onFail}
      instead={<button>Go back</button>}
    >
      On the map
    </CurioMap>,
  );
const pressAgree = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Agree and show the map" }),
  );

describe("NF-PRIV-03 asking before the first map", () => {
  it("NF-PRIV-03 no map opens and nothing is stored until someone agrees", () => {
    show();
    expect(screen.getByText(/keeps a random ID/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Go back" })).toBeVisible();
    expect(screen.queryByText("On the map")).toBeNull();
    expect(localStorage).toHaveLength(0);
    pressAgree();
    expect(screen.getByText("On the map")).toBeInTheDocument();
  });

  it("NF-PRIV-03 asks only once", () => {
    const { unmount } = show();
    pressAgree();
    unmount();
    show();
    expect(screen.getByText("On the map")).toBeInTheDocument();
  });

  it("NF-PRIV-03 the focus moves to where the map will be", () => {
    const { container } = show();
    pressAgree();
    expect(container.firstElementChild).toHaveFocus();
  });
});

describe("WEB-UI-04 the map", () => {
  beforeEach(() => agree());

  it("WEB-UI-04 can't be used until it has loaded", async () => {
    const { container } = show();
    expect(container.querySelector("[inert]")).toHaveTextContent("On the map");
    expect(onReady).not.toHaveBeenCalled();
    await loadMap();
    expect(container.querySelector("[inert]")).toBeNull();
    expect(onReady).toHaveBeenCalledWith(theMap);
  });

  it("WEB-UI-04 says when it can't load", async () => {
    show();
    await failMap();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The map couldn't load.",
    );
    expect(onFail).toHaveBeenCalledOnce();
  });

  it("WEB-UI-04 a lost tile isn't a failure, nor is anything once it has loaded", async () => {
    show();
    await loseATile();
    expect(screen.queryByRole("alert")).toBeNull();
    await loadMap();
    await failMap();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onFail).not.toHaveBeenCalled();
  });

  it("WEB-UI-04 goes on filling its box as what's round it changes", async () => {
    show();
    await loadMap();
    browser.resizeBox();
    expect(theMap.resize).toHaveBeenCalledOnce();
  });
});
