import { IconMapPin } from "@tabler/icons-react";
import type { RefObject } from "react";
import { nameOf, SEARCH_RADIUS_KM, type SearchPlace } from "@/shared/nearby";
import { Button } from "@/shared/ui/Button";
import styles from "./DiscoverHeader.module.css";
import { showView, VIEWS, type View } from "./view";

/** The top of Discover: which view it's in, where it's looking, and changing either. */
export function DiscoverHeader({
  headingRef,
  view,
  place,
  guessed,
  onChangeArea,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  view: View | null;
  place: SearchPlace | undefined;
  /** Whether the place is where the person's connection seems to be, not one they chose. */
  guessed: boolean;
  onChangeArea: () => void;
}) {
  return (
    <header className={styles.header}>
      <h1 ref={headingRef} tabIndex={-1}>
        Discover
      </h1>
      <div role="group" aria-label="View" className={styles.views}>
        {(Object.keys(VIEWS) as View[]).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === view}
            onClick={() => option !== view && showView(option)}
          >
            {VIEWS[option]}
          </button>
        ))}
      </div>
      {place && (
        <div className={styles.place}>
          <div>
            <p>
              Near <bdi>{nameOf(place)}</bdi>, within {SEARCH_RADIUS_KM} km
            </p>
            {guessed && (
              <p className={styles.quiet}>A guess from your connection</p>
            )}
          </div>
          <Button
            variant="secondary"
            icon={<IconMapPin aria-hidden="true" />}
            onClick={onChangeArea}
          >
            Change area
          </Button>
        </div>
      )}
    </header>
  );
}
