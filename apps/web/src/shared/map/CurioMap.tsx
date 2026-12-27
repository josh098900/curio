"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import { Map, type MapProps } from "@vis.gl/react-mapbox";
import type { Map as MapboxMap } from "mapbox-gl";
import { useEffect, useRef, useState } from "react";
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
  onReady: (map: MapboxMap) => void;
};

/**
 * A Mapbox map in the theme's colours, filling its box, once someone has agreed to what Mapbox keeps
 * in their browser. It brings Mapbox GL JS with it, about half a megabyte, so load it only when a
 * map opens, and only in the browser.
 */
export function CurioMap(props: CurioMapProps) {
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
      {agreed ? <LoadedMap {...props} /> : <AskFirst onAgree={showMap} />}
    </div>
  );
}

function LoadedMap({ children, onReady, ...props }: CurioMapProps) {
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
          onLoad={({ target }) => {
            setMap(target);
            onReady(target);
          }}
          onError={() => setFailed(true)}
        >
          {children}
        </Map>
      </div>
      {/* Once the map is up, a lost tile is no reason to say it failed. */}
      {failed && !map && (
        <div className={styles.failure}>
          <Banner tone="error" title="The map didn't load.">
            Check your connection, then open it again.
          </Banner>
        </div>
      )}
    </>
  );
}
