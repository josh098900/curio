import { useEffect, useId, useRef } from "react";
import type { SearchPlace } from "@/shared/nearby";
import { PlaceSearch } from "@/shared/places/PlaceSearch";
import { UseMyLocation } from "@/shared/places/UseMyLocation";
import { Button } from "@/shared/ui/Button";
import styles from "./LocationPicker.module.css";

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
  const titleId = useId();

  useEffect(() => dialog.current?.showModal(), []);

  function choose(place: SearchPlace) {
    // Closed first, so the browser gives the focus back before the page moves it on.
    dialog.current?.close();
    onChoose(place);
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

      <UseMyLocation
        explanation="Curio uses it to show what's near you and how far away things are. Other people never see your location, and it's never stored. On the map, Mapbox sees roughly where you are."
        onFound={(centre) => choose({ name: null, centre })}
      />

      <PlaceSearch
        label="Search for a city or area"
        hint="Mapbox finds the places, so it sees what you search for. Curio never stores it."
        failure="Search isn't working. Try again later."
        onChoose={({ name, centre }) => choose({ name, centre })}
      />
    </dialog>
  );
}
