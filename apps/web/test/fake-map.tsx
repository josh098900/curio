// A stand-in for Mapbox's map, which jsdom can't draw: it keeps its middle, moves when it's told to,
// and says so as the real one does. A test that uses it mocks "@vis.gl/react-mapbox" with
// fakeMapbox().
import type { MapProps, MarkerProps } from "@vis.gl/react-mapbox";
import { act } from "@testing-library/react";
import { vi } from "vitest";

type LngLat = { lng: number; lat: number; wrap(): LngLat };
const lngLat = (lng: number, lat: number): LngLat => ({
  lng,
  lat,
  wrap: () => lngLat(lng > 180 ? lng - 360 : lng, lat),
});

let canvas: HTMLCanvasElement | null;
let centre: LngLat;
let map: MapProps;
let marker: MarkerProps | null;

/** The map itself, as Mapbox gives it once it has loaded. */
export const theMap = {
  getCenter: () => centre,
  getCanvas: () => canvas,
  getContainer: () => canvas!.parentElement,
  jumpTo: vi.fn(({ center }: { center: { lng: number; lat: number } }) => {
    centre = lngLat(center.lng, center.lat);
    map.onMoveEnd?.({ target: theMap } as never);
  }),
  stop: vi.fn(),
  resize: vi.fn(),
};

export const thePin = () => marker;

const tell = (event: keyof MapProps, details: object) =>
  act(async () => map[event](details));

export const loadMap = () => tell("onLoad", { target: theMap });
export const failMap = () => tell("onError", {});
export const tapMap = (lng: number, lat: number) =>
  tell("onClick", { lngLat: lngLat(lng, lat) });

/** Moves the map as a person does, by dragging it or with the arrow keys. */
export function moveMap(lng: number, lat: number) {
  centre = lngLat(lng, lat);
  return tell("onMoveEnd", { target: theMap });
}

/** Zooms or turns the map where it is, or changes its size, which Mapbox also calls moving. */
export const zoomMap = () => tell("onMoveEnd", { target: theMap });

export const dropPin = (lng: number, lat: number) =>
  act(async () => marker!.onDragEnd!({ lngLat: lngLat(lng, lat) } as never));

export const fakeMapbox = () => ({
  Map: function Map(props: MapProps) {
    map = props;
    return (
      <div>
        <canvas ref={(drawn) => void (canvas = drawn)} tabIndex={0} />
        {props.children}
      </div>
    );
  },
  Marker: function Marker(props: MarkerProps) {
    marker = props;
    return <span>Pin</span>;
  },
});

/**
 * Starts the stand-in map afresh, and stubs what jsdom hasn't got that a map needs. Gives a way to
 * say the map's box has changed size.
 */
export function standInForTheBrowser() {
  marker = null;
  centre = lngLat(0, 25);
  let boxResized = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(resized: () => void) {
        boxResized = resized;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  return { resizeBox: () => boxResized() };
}
