import { IconCurrentLocation } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import type { SearchPlace } from "@/shared/nearby";
import { PlaceSearch } from "@/shared/places/PlaceSearch";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import styles from "./LocationPicker.module.css";

const BLOCKED =
  "Location is blocked for Curio. To allow it, change this site's location setting in your browser, or search for a place instead.";
const NOT_FOUND =
  "Your location couldn't be found. Try again, or search for a place instead.";

const LOCATION_OPTIONS = { timeout: 15_000, maximumAge: 5 * 60_000 };

/** To about 100 metres, which is all it takes to say what's near. */
const roughly = (degrees: number) => Number(degrees.toFixed(3));

/**
 * S15: where to look, by the device's location or by searching. Someone is told what their location
 * is for before the browser asks for it. Neither it nor a place found is ever stored.
 */
export function LocationPicker({
  onChoose,
  onClose,
}: {
  onChoose: (place: SearchPlace) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const locationButton = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [explaining, setExplaining] = useState(false);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => dialog.current?.showModal(), []);

  function choose(place: SearchPlace) {
    // Closed first, so the browser gives the focus back before the page moves it on.
    dialog.current?.close();
    onChoose(place);
  }

  async function askForLocation() {
    const { state } = await navigator.permissions.query({
      name: "geolocation",
    });
    if (state === "prompt") setExplaining(!explaining);
    else locate();
  }

  function stopExplaining() {
    setExplaining(false);
    locationButton.current?.focus();
  }

  function locate() {
    stopExplaining();
    setProblem(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // The picker may have been closed while the device was looking.
        if (!dialog.current?.open) return;
        choose({
          name: null,
          centre: {
            lat: roughly(coords.latitude),
            lng: roughly(coords.longitude),
          },
        });
      },
      ({ code, PERMISSION_DENIED }) => {
        setLocating(false);
        setProblem(code === PERMISSION_DENIED ? BLOCKED : NOT_FOUND);
      },
      LOCATION_OPTIONS,
    );
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className={styles.dialog}
    >
      <div className={styles.head}>
        <h2 id={titleId}>Choose a place</h2>
        <Button variant="text" onClick={() => dialog.current?.close()}>
          Close
        </Button>
      </div>

      <div className={styles.location}>
        <Button
          ref={locationButton}
          variant="secondary"
          wide
          icon={<IconCurrentLocation aria-hidden="true" />}
          aria-expanded={explaining}
          onClick={askForLocation}
        >
          Use my location
        </Button>
        {explaining && (
          <div className={styles.explanation}>
            <p>
              Curio uses it to show what&apos;s near you and how far away things
              are. Other people never see your location, and it&apos;s never
              stored.
            </p>
            <p>Your browser will ask you next.</p>
            <div className={styles.answers}>
              <Button onClick={locate}>Continue</Button>
              <Button variant="text" onClick={stopExplaining}>
                Not now
              </Button>
            </div>
          </div>
        )}
        <p role="status">{locating && "Finding where you are…"}</p>
        {problem && <Banner tone="error">{problem}</Banner>}
      </div>

      <PlaceSearch
        label="Search for a city or area"
        hint="Mapbox finds the places, so it sees what you search for. Curio never stores it."
        failure="Search isn't working. Try again later."
        onChoose={({ name, centre }) => choose({ name, centre })}
      />
    </dialog>
  );
}
