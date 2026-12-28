import type { NearbyActivity } from "@curio/contracts";
import {
  Marker,
  NavigationControl,
  type MarkerInstance,
} from "@vis.gl/react-mapbox";
import type { Map as MapboxMap } from "mapbox-gl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CurioMap } from "@/shared/map/CurioMap";
import type { SearchPlace } from "@/shared/nearby";
import { clockTime, dayText, daysAway } from "@/shared/times";
import kinds from "@/shared/ui/categories.module.css";
import { CategoryIcon } from "@/shared/ui/CategoryIcon";
import styles from "./PinMap.module.css";
import { boxRound, groupPins } from "./pins";

/** A public point is the middle of a square kilometre, so a closer look would say more than it knows. */
const CLOSEST_ZOOM = 14;
/** Room for half a pin at the map's edges, and no closer than a few streets for activities all in one area. */
const OPENING_FIT = { padding: 56, maxZoom: 13 };

/** Mapbox calls every marker an image, which would hide what's in it from a screen reader. */
function showWhatsInside(marker: MarkerInstance | null) {
  marker?.getElement().removeAttribute("role");
  marker?.getElement().removeAttribute("aria-label");
}

/**
 * The map of S11, its pins each a button. Loaded when it's opened, with Mapbox's styles and the
 * wrapper that fetches Mapbox itself once someone has agreed.
 */
export default function PinMap({
  activities,
  place,
  isTheirs,
  now,
  picked,
  onPick,
  onFail,
  instead,
}: {
  activities: NearbyActivity[];
  place: SearchPlace;
  /** Whether the place is where the person said they are. */
  isTheirs: boolean;
  now: number;
  /** The ids of the activities at the pin last pressed. */
  picked: string[];
  onPick: (activities: NearbyActivity[]) => void;
  onFail: () => void;
  /** What someone can do rather than agree to the map. */
  instead: ReactNode;
}) {
  const [map, setMap] = useState<MapboxMap | null>(null);
  const [zoom, setZoom] = useState(0);
  const seen = useRef(activities);

  // Zooms out for a new pin that's out of view, and otherwise leaves the map where it is.
  useEffect(() => {
    if (!map) return;
    const added = activities.filter((one) => !seen.current.includes(one));
    seen.current = activities;
    const view = map.getBounds()!;
    // A map that reaches past the 180° line counts on past it, one way or the other.
    const isInView = ({ approx_lng, approx_lat }: NearbyActivity) =>
      [-360, 0, 360].some((turn) =>
        view.contains([approx_lng + turn, approx_lat]),
      );
    if (!added.every(isInView))
      map.fitBounds(boxRound(place.centre, activities), OPENING_FIT);
  }, [map, activities, place]);

  function centreOn({ approx_lng, approx_lat }: NearbyActivity) {
    // Mapbox heads for the middle of the box it last measured, which the sheet has just changed.
    map?.resize();
    map?.easeTo({ center: [approx_lng, approx_lat] });
  }

  return (
    <CurioMap
      initialViewState={{
        bounds: boxRound(place.centre, activities),
        fitBoundsOptions: OPENING_FIT,
      }}
      maxZoom={CLOSEST_ZOOM}
      onReady={(opened) => {
        setMap(opened);
        setZoom(opened.getZoom());
      }}
      onZoomEnd={({ target }) => setZoom(target.getZoom())}
      onFail={onFail}
      instead={instead}
    >
      <NavigationControl />
      {isTheirs && (
        <Marker
          ref={showWhatsInside}
          longitude={place.centre.lng}
          latitude={place.centre.lat}
        >
          <p className={styles.here}>You&apos;re here</p>
        </Marker>
      )}
      {map &&
        groupPins(activities, zoom).map((group) => {
          const [soonest] = group;
          const isPicked = group.some(({ id }) => picked.includes(id));
          return (
            <Marker
              key={soonest.id}
              ref={showWhatsInside}
              longitude={soonest.approx_lng}
              latitude={soonest.approx_lat}
              className={isPicked ? styles.onTop : undefined}
            >
              <button
                type="button"
                aria-current={isPicked || undefined}
                className={styles.pin}
                // A pin the keyboard reaches can be off the map's edge.
                onFocus={() => centreOn(soonest)}
                onClick={() => {
                  onPick(group);
                  centreOn(soonest);
                }}
              >
                {group.length > 1 ? (
                  `${group.length} activities`
                ) : (
                  <PinLabel activity={soonest} now={now} />
                )}
              </button>
            </Marker>
          );
        })}
    </CurioMap>
  );
}

/** The kind of plan and when it starts: the time if that's today, or else the day. */
function PinLabel({
  activity: { category, title, starts_at, timezone },
  now,
}: {
  activity: NearbyActivity;
  now: number;
}) {
  const isToday = daysAway(starts_at, timezone, now) === 0;
  return (
    <>
      <span className={`${styles.kind} ${kinds[category]}`}>
        <CategoryIcon category={category} />
      </span>
      {isToday
        ? clockTime(starts_at, timezone)
        : dayText(starts_at, timezone, now)}{" "}
      <bdi className="visually-hidden">{title}</bdi>
    </>
  );
}
