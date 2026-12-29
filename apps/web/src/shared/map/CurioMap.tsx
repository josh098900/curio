"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { AttributionControl, Map, type MapProps } from "@vis.gl/react-mapbox";
import type { Map as MapboxMap } from "mapbox-gl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "../media-query";
import { Banner } from "../ui/Banner";
import { agree, hasAgreed } from "./agreement";
import { AskFirst } from "./AskFirst";
import styles from "./CurioMap.module.css";

const DAY_STYLE = "mapbox://styles/mapbox/streets-v12";
const NIGHT_STYLE = "mapbox://styles/mapbox/dark-v11";

type CurioMapProps = Omit<
  MapProps,
  "mapboxAccessToken" | "mapStyle" | "onLoad" | "onError"
> & {
  /** Given the map once it has loaded. */
  onReady?: (map: MapboxMap) => void;
  /** Told if the map can't load. */
  onFail?: () => void;
};

/**
 * A Mapbox map in the theme's colours, filling its box, once someone has agreed to what Mapbox keeps
 * in their browser. Only then is Mapbox GL JS fetched, about half a megabyte. This brings Mapbox's
 * styles with it, so load it only when a map opens, and only in the browser.
 */
export function CurioMap({
  instead,
  ...props
}: CurioMapProps & {
  /** What someone can do rather than agree, under the question. */
  instead?: ReactNode;
}) {
  const [agreed, setAgreed] = useState(hasAgreed);
  const box = useRef<HTMLDivElement>(null);

  function showMap() {
    agree();
    setAgreed(true);
    // The button pressed goes, so the focus moves to where the map will be.
    box.current?.focus();
  }

  return (
    <div ref={box} tabIndex={-1} className={styles.box}>
      {agreed ? (
        <LoadedMap {...props} />
      ) : (
        <AskFirst onAgree={showMap} instead={instead} />
      )}
    </div>
  );
}

function LoadedMap({ children, onReady, onFail, ...props }: CurioMapProps) {
  const dark = useMediaQuery("(prefers-color-scheme: dark)");
  const [map, setMap] = useState<MapboxMap | null>(null);
  const [failed, setFailed] = useState(false);

  // Mapbox redraws when the window changes size, but not when only the map's box does.
  useEffect(() => {
    if (!map) return;
    const sizeWatcher = new ResizeObserver(() => map.resize());
    sizeWatcher.observe(map.getContainer());
    return () => sizeWatcher.disconnect();
  }, [map]);

  /** A square of the map that's lost is no reason to say it failed, nor is anything once it's up. */
  function noteError(error: object) {
    if (map || "tile" in error) return;
    setFailed(true);
    onFail?.();
  }

  return (
    <>
      {/* Inert until it has loaded, so nobody can place anything on a map they can't see. */}
      <div inert={!map} className={styles.map}>
        <Map
          {...props}
          mapboxAccessToken={process.env.NEXT_PUBLIC_MAPBOX_TOKEN}
          mapStyle={dark ? NIGHT_STYLE : DAY_STYLE}
          // Mapbox's report on how fast the map ran, which Curio has no use for.
          performanceMetricsCollection={false}
          // Replaced below by one that never folds away, as Mapbox's own does on a narrow map.
          attributionControl={false}
          onLoad={({ target }) => {
            setMap(target);
            onReady?.(target);
          }}
          onError={noteError}
        >
          <AttributionControl compact={false} />
          {children}
        </Map>
      </div>
      {failed && !map && (
        <div className={styles.failure}>
          <Banner tone="error" title="The map couldn't load.">
            Check your connection, then open it again.
          </Banner>
        </div>
      )}
    </>
  );
}
