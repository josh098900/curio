// A stand-in for Mapbox's map, which jsdom can't draw: it keeps its middle, moves when it's told to,
// and says so as the real one does. A test that uses it mocks "@vis.gl/react-mapbox" with
// fakeMapbox().
import type { MapProps, MarkerProps } from "@vis.gl/react-mapbox";
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { stubScreen } from "./fake-browser";

type LngLat = { lng: number; lat: number; wrap(): LngLat };
const lngLat = (lng: number, lat: number): LngLat => ({
  lng,
  lat,
  wrap: () => lngLat(lng > 180 ? lng - 360 : lng, lat),
});

let canvas: HTMLCanvasElement | null;
let centre: LngLat;
let zoom: number;
let map: MapProps;
let marker: MarkerProps | null;

/** The map itself, as Mapbox gives it once it has loaded. */
export const theMap = {
  getCenter: () => centre,
  getZoom: () => zoom,
  getCanvas: () => canvas,
  getContainer: () => canvas!.parentElement,
  jumpTo: vi.fn(({ center }: { center: { lng: number; lat: number } }) => {
    centre = lngLat(center.lng, center.lat);
    map.onMoveEnd?.({ target: theMap } as never);
  }),
  easeTo: vi.fn(),
  /** Everything is in view, unless a test says otherwise. */
  getBounds: vi.fn<() => { contains: (point: [number, number]) => boolean }>(
    () => ({ contains: () => true }),
  ),
  fitBounds:
    vi.fn<
      (box: [[number, number], [number, number]], options: object) => void
    >(),
  stop: vi.fn(),
  resize: vi.fn(),
};

export const thePin = () => marker;
/** What the map was told as it opened, such as where to look. */
export const theMapsProps = () => map;

const tell = (event: keyof MapProps, details: object) =>
  act(async () => map[event](details));

export const loadMap = () => tell("onLoad", { target: theMap });
export const failMap = (error = {}) => tell("onError", error);
/** One square of the map couldn't be fetched, which Mapbox reports as an error too. */
export const loseATile = () => tell("onError", { tile: {} });
export const tapMap = (lng: number, lat: number) =>
  tell("onClick", { lngLat: lngLat(lng, lat) });

/** Moves the map as a person does, by dragging it or with the arrow keys. */
export function moveMap(lng: number, lat: number) {
  centre = lngLat(lng, lat);
  return tell("onMoveEnd", { target: theMap });
}

/** Zooms or turns the map where it is, or changes its size, which Mapbox also calls moving. */
export const zoomMap = () => tell("onMoveEnd", { target: theMap });

export function zoomTo(level: number) {
  zoom = level;
  return tell("onZoomEnd", { target: theMap });
}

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
  // Mapbox calls every marker an image, unless its element says otherwise.
  Marker: function Marker({
    ref,
    ...props
  }: MarkerProps & {
    ref?: (marker: { getElement: () => HTMLElement } | null) => void;
  }) {
    marker = props;
    return (
      <div
        ref={(element) => ref?.(element && { getElement: () => element })}
        role="img"
        aria-label="Map marker"
      >
        {props.children}
      </div>
    );
  },
  AttributionControl: () => null,
  NavigationControl: () => null,
});

/**
 * Starts the stand-in map afresh, and stubs what jsdom hasn't got that a map needs. Gives a way to
 * say the map's box has changed size.
 */
export function standInForTheBrowser() {
  marker = null;
  centre = lngLat(0, 25);
  zoom = 14;
  theMap.getBounds.mockReset();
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
  stubScreen({ wide: false });
  return { resizeBox: () => boxResized() };
}
