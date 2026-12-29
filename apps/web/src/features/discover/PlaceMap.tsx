import type { Point } from "@curio/contracts";
import { IconMapPinFilled } from "@tabler/icons-react";
import { Marker, NavigationControl } from "@vis.gl/react-mapbox";
import { CurioMap } from "@/shared/map/CurioMap";
import styles from "./PlaceMap.module.css";

/** A public point is the middle of a square kilometre, so a closer look would say more than it knows. */
const AREA_VIEW = { zoom: 13, maxZoom: 14 };
/** Close enough to tell one side of a street from the other. */
const STREET_VIEW = { zoom: 16 };

/** Where people meet, or roughly where, on a map. Loaded when it's opened, since it brings the map with it. */
export default function PlaceMap({
  point,
  exact = false,
}: {
  point: Point;
  exact?: boolean;
}) {
  const { zoom, ...limits } = exact ? STREET_VIEW : AREA_VIEW;
  const at = { longitude: point.lng, latitude: point.lat };
  return (
    <div className={styles.map}>
      <CurioMap initialViewState={{ ...at, zoom }} {...limits}>
        <NavigationControl />
        <Marker {...at} anchor={exact ? "bottom" : "center"}>
          {exact ? (
            <IconMapPinFilled aria-hidden="true" className={styles.pin} />
          ) : (
            <p className={styles.area}>Round here</p>
          )}
        </Marker>
      </CurioMap>
    </div>
  );
}
