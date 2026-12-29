import type { NearbyActivity } from "@curio/contracts";
import { IconRefresh } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { reportBrowserError } from "@/shared/browser-errors";
import { useMediaQuery } from "@/shared/media-query";
import type { SearchPlace } from "@/shared/nearby";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { ActivityList } from "./ActivityList";
import styles from "./ActivityMap.module.css";
import { countText } from "./facts";
import { MapPinSheet } from "./MapPinSheet";
import { showView, type ViewProps } from "./view";

type PinMap = typeof import("./PinMap").default;

/**
 * S11: what's on as pins, each only roughly where it is. Pressing one picks out its rows in the list
 * beside the map on desktop, and opens a sheet on phones, where the map has the screen to itself. If
 * the map can't load, the list is there instead.
 */
export function ActivityMap({
  place,
  guessed,
  ...shown
}: ViewProps & {
  place: SearchPlace;
  /** Whether the place is a guess from the person's connection. */
  guessed: boolean;
}) {
  const { activities, more, loading, failure, loadMore, now } = shown;
  const wide = useMediaQuery("(min-width: 900px)");
  const view = useRef<HTMLDivElement>(null);
  const mapSide = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const [PinMap, setPinMap] = useState<PinMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const atPin = activities.filter(({ id }) => picked.includes(id));

  // By hand rather than with onDemand(): when the map fails, the list takes its place, and it can also
  // fail once it has loaded.
  useEffect(() => {
    if (failed) return;
    import("./PinMap")
      .then(({ default: loaded }) => setPinMap(() => loaded))
      .catch((error) => {
        reportBrowserError(error);
        setFailed(true);
      });
  }, [failed]);

  function tryAgain() {
    setFailed(false);
    // The button pressed goes, so the focus moves to where the map will be.
    mapSide.current?.focus();
  }

  function pick(group: NearbyActivity[]) {
    // Rendered at once, so the row or the sheet's card is there to give the focus to.
    flushSync(() => setPicked(group.map(({ id }) => id)));
    view.current?.querySelector<HTMLElement>("[data-picked]")?.focus();
  }

  function closeSheet() {
    const pin = mapSide.current?.querySelector<HTMLElement>("[aria-current]");
    // The sheet goes first, as the pin brings the map to it on getting the focus.
    flushSync(() => setPicked([]));
    pin?.focus();
  }

  const withList = wide || failed;
  return (
    <div
      ref={view}
      data-fills={withList ? undefined : true}
      className={styles.view}
    >
      <div ref={mapSide} tabIndex={-1} className={styles.mapSide}>
        {failed ? (
          <>
            <Banner tone="error" title="The map couldn't load.">
              Everything that&apos;s on is in the list.
            </Banner>
            <Button
              variant="secondary"
              icon={<IconRefresh aria-hidden="true" />}
              onClick={tryAgain}
            >
              Try again
            </Button>
          </>
        ) : (
          <>
            <div className={styles.map}>
              {PinMap ? (
                <PinMap
                  activities={activities}
                  place={place}
                  isTheirs={place.name === null && !guessed}
                  now={now}
                  picked={picked}
                  onPick={pick}
                  onFail={() => setFailed(true)}
                  instead={
                    !wide && (
                      <Button variant="text" onClick={() => showView("list")}>
                        See the list instead
                      </Button>
                    )
                  }
                />
              ) : (
                <p className={styles.loading}>Loading the map…</p>
              )}
            </div>
            {!wide && atPin.length > 0 ? (
              <MapPinSheet
                key={picked[0]}
                {...shown}
                activities={atPin}
                onClose={closeSheet}
              />
            ) : (
              <div className={styles.foot}>
                <p ref={count} role="status" tabIndex={-1}>
                  {countText(activities.length, more)}. Pins show the area, not
                  the exact place.
                </p>
                {!wide && failure && <Banner tone="error">{failure}</Banner>}
                {!wide && more && (
                  <Button
                    variant="secondary"
                    disabled={loading}
                    onClick={() => {
                      // The button may go with the last page.
                      count.current?.focus();
                      loadMore(() => false);
                    }}
                  >
                    {loading ? "Loading…" : "Show more"}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {withList && <ActivityList {...shown} picked={picked} />}
    </div>
  );
}
