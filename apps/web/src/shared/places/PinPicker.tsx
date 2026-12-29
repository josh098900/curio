"use client";

import type { Point } from "@curio/contracts";
import timeZoneAt from "@photostructure/tz-lookup";
import { IconMapPin, IconMapPinFilled } from "@tabler/icons-react";
import { Marker } from "@vis.gl/react-mapbox";
import type { Map as MapboxMap } from "mapbox-gl";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CurioMap } from "../map/CurioMap";
import { Button } from "../ui/Button";
import styles from "./PinPicker.module.css";
import { PlaceSearch } from "./PlaceSearch";
import { UseMyLocation } from "./UseMyLocation";

/** Close enough to tell one side of a street from the other. */
const STREET_ZOOM = 16;
/** Where the map opens with no pin yet: the whole world. */
const WORLD = { longitude: 0, latitude: 25, zoom: 1 };
/** In degrees, about ten centimetres: more than Mapbox's sums move the middle by in a zoom. */
const SAME_SPOT = 1e-6;

/** Where someone put the pin, and the time zone there. */
export type PinnedPlace = { point: Point; timeZone: string };

/** A place on the map as a point. A map scrolled round the world counts on past 180 degrees. */
function toPoint(place: { wrap(): Point }): Point {
  const { lat, lng } = place.wrap();
  return { lat, lng };
}

const isSameSpot = (one: Point, other: Point) =>
  Math.abs(one.lat - other.lat) < SAME_SPOT &&
  Math.abs(one.lng - other.lng) < SAME_SPOT;

/**
 * Where something is, as a pin on a map. The pin goes where someone taps, where they drag it, or in
 * the middle of the map, which the keyboard's arrows move. Search only moves the map, so what's used
 * is always the pin's own position. Loaded when it's opened, since it brings the map with it.
 */
export default function PinPicker({
  title,
  marks,
  seenBy,
  current,
  disabled,
  onUse,
  onClose,
  children,
}: {
  /** What's being placed, such as "Meeting point". */
  title: string;
  /** What the pin marks, such as "the meeting point". */
  marks: string;
  /** Who sees the pin, such as "people who join see it". */
  seenBy: string;
  current: Point | null;
  /** Whether something in `children` is still wrong, so the pin can't be used yet. */
  disabled?: boolean;
  onUse: (place: PinnedPlace) => void;
  onClose: () => void;
  /** What else is asked about the place, under the pin. */
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [map, setMap] = useState<MapboxMap | null>(null);
  const [pin, setPin] = useState<Point | null>(current);
  // Where the map opened, or what the search found, until the person moves the map off it. Zooming,
  // turning and resizing leave the middle where it is, so they don't count.
  const [notYetMovedFrom, setNotYetMovedFrom] = useState<Point | null>(null);

  useEffect(() => dialog.current?.showModal(), []);

  const openingView = current
    ? {
        longitude: current.lng,
        latitude: current.lat,
        zoom: STREET_ZOOM,
      }
    : WORLD;

  function showMap(opened: MapboxMap) {
    setMap(opened);
    setNotYetMovedFrom(toPoint(opened.getCenter()));
  }

  /** Jumps there rather than flying, so the map is never still on its way when a pin is placed. */
  const showPoint = (center: Point) =>
    map?.jumpTo({ center, zoom: STREET_ZOOM });

  function showPlace(centre: Point) {
    goTo(centre);
    setNotYetMovedFrom(centre);
  }

  function goTo(centre: Point) {
    showPoint(centre);
    // What was pressed may be gone, so the focus moves to the map, ready for the arrow keys.
    map?.getCanvas().focus();
  }

  function placePin() {
    if (!map) return;
    // An arrow key or a flick can still be moving it.
    map.stop();
    setPin(toPoint(map.getCenter()));
  }

  function liftPin(from: Point) {
    showPoint(from);
    setNotYetMovedFrom(null);
    setPin(null);
  }

  function confirm() {
    if (!pin) return;
    onUse({ point: pin, timeZone: timeZoneAt(pin.lat, pin.lng) });
    // Closed rather than taken away, so the browser gives the focus back to the form.
    dialog.current?.close();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className={styles.dialog}
    >
      <div className={styles.panel}>
        <div className={styles.head}>
          <h2 id={titleId}>{title}</h2>
          <Button variant="text" onClick={() => dialog.current?.close()}>
            Close
          </Button>
        </div>
        <PlaceSearch
          label="Search for a place"
          hint="Search moves the map. Nothing you search is saved."
          failure="Search isn't working. You can still move the map yourself."
          disabled={!map}
          near={() => toPoint(map!.getCenter())}
          onChoose={({ centre }) => showPlace(centre)}
        />
        <UseMyLocation
          explanation={`Curio uses it to move the map to where you are, and never stores it. Only the pin you place is saved, and ${seenBy}. Mapbox, which draws the map, sees roughly where you are.`}
          disabled={!map}
          onFound={goTo}
        />
      </div>

      <div className={styles.map}>
        <CurioMap
          initialViewState={openingView}
          onReady={showMap}
          onMoveEnd={({ target }) => {
            const middle = toPoint(target.getCenter());
            setNotYetMovedFrom((from) =>
              from && isSameSpot(from, middle) ? from : null,
            );
          }}
          onClick={({ lngLat }) => setPin(toPoint(lngLat))}
        >
          {pin && (
            <Marker
              longitude={pin.lng}
              latitude={pin.lat}
              anchor="bottom"
              draggable
              onDragEnd={({ lngLat }) => setPin(toPoint(lngLat))}
            >
              <IconMapPinFilled aria-hidden="true" className={styles.pin} />
            </Marker>
          )}
        </CurioMap>
        {map && !pin && (
          <IconMapPin
            aria-hidden="true"
            className={`${styles.pin} ${styles.waiting}`}
          />
        )}
      </div>

      <div className={styles.panel}>
        <p role="status">
          {pin
            ? "Pin placed"
            : `Tap the map, or move it until the pin sits on ${marks}. The arrow keys move it too.`}
        </p>
        {/* One button for both, so it keeps the focus when it's pressed. */}
        <Button
          variant="secondary"
          wide
          disabled={!map || (!pin && notYetMovedFrom !== null)}
          onClick={() => (pin ? liftPin(pin) : placePin())}
        >
          {pin ? "Move" : "Place pin at centre"}
        </Button>
        {children}
        <Button wide disabled={!pin || disabled} onClick={confirm}>
          Use this {title.toLowerCase()}
        </Button>
      </div>
    </dialog>
  );
}
