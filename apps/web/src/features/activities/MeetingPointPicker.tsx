"use client";

import {
  checkText,
  countCharacters,
  FIELD_RULE_MESSAGES,
  MEETING_NOTE,
  type Point,
} from "@curio/contracts";
import timeZoneAt from "@photostructure/tz-lookup";
import { IconMapPin, IconMapPinFilled } from "@tabler/icons-react";
import { Marker } from "@vis.gl/react-mapbox";
import type { Map as MapboxMap } from "mapbox-gl";
import { useEffect, useId, useRef, useState } from "react";
import { CurioMap } from "@/shared/map/CurioMap";
import { PlaceSearch } from "@/shared/places/PlaceSearch";
import { UseMyLocation } from "@/shared/places/UseMyLocation";
import { Button } from "@/shared/ui/Button";
import { Optional, TextArea } from "@/shared/ui/fields";
import type { MeetingPoint } from "./activityDraft";
import styles from "./MeetingPointPicker.module.css";

/** Close enough to tell one side of a street from the other. */
const STREET_ZOOM = 16;
/** Where the map opens with no meeting point yet: the whole world. */
const WORLD = { longitude: 0, latitude: 25, zoom: 1 };
/** In degrees, about ten centimetres: more than Mapbox's sums move the middle by in a zoom. */
const SAME_SPOT = 1e-6;

/** A place on the map as a point. A map scrolled round the world counts on past 180 degrees. */
function toPoint(place: { wrap(): Point }): Point {
  const { lat, lng } = place.wrap();
  return { lat, lng };
}

const isSameSpot = (one: Point, other: Point) =>
  Math.abs(one.lat - other.lat) < SAME_SPOT &&
  Math.abs(one.lng - other.lng) < SAME_SPOT;

/**
 * S25: where people meet. The pin goes where the host taps, where they drag it, or in the middle of
 * the map, which the keyboard's arrows move. Search only moves the map, so what's used is always
 * the pin's own position. Loaded when it's opened, since it brings the map with it.
 */
export default function MeetingPointPicker({
  current,
  onUse,
  onClose,
}: {
  current: MeetingPoint | null;
  onUse: (meetingPoint: MeetingPoint) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [map, setMap] = useState<MapboxMap | null>(null);
  const [pin, setPin] = useState<Point | null>(current?.point ?? null);
  // Where the map opened, or what the search found, until the host moves the map off it. Zooming,
  // turning and resizing leave the middle where it is, so they don't count.
  const [notYetMovedFrom, setNotYetMovedFrom] = useState<Point | null>(null);
  const [note, setNote] = useState(current?.note ?? "");

  useEffect(() => dialog.current?.showModal(), []);

  const openingView = current
    ? {
        longitude: current.point.lng,
        latitude: current.point.lat,
        zoom: STREET_ZOOM,
      }
    : WORLD;
  const noteVerdict = checkText(note, MEETING_NOTE);
  const noteError =
    "rule" in noteVerdict ? FIELD_RULE_MESSAGES[noteVerdict.rule] : undefined;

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
    onUse({ point: pin, timeZone: timeZoneAt(pin.lat, pin.lng), note });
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
          <h2 id={titleId}>Meeting point</h2>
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
          explanation="Curio uses it to move the map to where you are, and never stores it. Only the pin you place is saved, and people who join see it. Mapbox, which draws the map, sees roughly where you are."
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
            : "Tap the map, or move it until the pin sits on the meeting point. The arrow keys move it too."}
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
        <TextArea
          label={
            <>
              Note for people going
              <Optional />
            </>
          }
          hint={`${countCharacters(note)} of ${MEETING_NOTE.max} characters. Only people who join will see this.`}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          error={noteError}
        />
        <Button wide disabled={!pin || Boolean(noteError)} onClick={confirm}>
          Use this meeting point
        </Button>
      </div>
    </dialog>
  );
}
