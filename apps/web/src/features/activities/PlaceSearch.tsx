"use client";

import type { Point } from "@curio/contracts";
import { IconSearch } from "@tabler/icons-react";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/shared/ui/Button";
import { TextField } from "@/shared/ui/fields";
import styles from "./PlaceSearch.module.css";
import { searchPlaces, type Place } from "./places";

/** Finds places to move the map to. `near` gives the middle of the map, whose places come first. */
export function PlaceSearch({
  disabled,
  near,
  onChoose,
}: {
  /** While there's no map to move. */
  disabled: boolean;
  near: () => Point;
  onChoose: (centre: Point) => void;
}) {
  const [words, setWords] = useState("");
  const [places, setPlaces] = useState<Place[]>([]);
  const [status, setStatus] = useState("");
  const [searching, startSearch] = useTransition();

  function search(event: FormEvent) {
    event.preventDefault();
    if (!words.trim()) return;
    startSearch(async () => {
      try {
        const found = await searchPlaces(words, near());
        setPlaces(found);
        setStatus(countOf(found));
      } catch {
        setPlaces([]);
        setStatus("Search isn't working. You can still move the map yourself.");
      }
    });
  }

  function choose(place: Place) {
    setPlaces([]);
    setStatus("");
    onChoose(place.centre);
  }

  return (
    <div className={styles.search}>
      <form role="search" onSubmit={search} className={styles.form}>
        <TextField
          label="Search for a place"
          type="search"
          value={words}
          onChange={(event) => setWords(event.target.value)}
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={disabled || searching}
          icon={<IconSearch aria-hidden="true" />}
        >
          Search
        </Button>
      </form>
      <p className={styles.hint}>
        Search moves the map. Nothing you search is saved.
      </p>
      <p role="status">{status}</p>
      {places.length > 0 && (
        <ul className={styles.places}>
          {places.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                className={styles.place}
                onClick={() => choose(place)}
              >
                <strong>{place.name}</strong> {place.area}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function countOf(places: Place[]) {
  if (places.length === 0) return "No places found.";
  if (places.length === 1) return "1 place found.";
  return `${places.length} places found.`;
}
