"use client";

import type { Point } from "@curio/contracts";
import { IconSearch } from "@tabler/icons-react";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "../ui/Button";
import { TextField } from "../ui/fields";
import styles from "./PlaceSearch.module.css";
import { searchPlaces, type Place } from "./places";

/** Finds a place by name, through Mapbox. */
export function PlaceSearch({
  label,
  hint,
  failure,
  disabled = false,
  near,
  onChoose,
}: {
  label: string;
  hint: string;
  /** What to do instead when the search isn't working. */
  failure: string;
  disabled?: boolean;
  /** The point whose nearest matches come first. Mapbox is told roughly where it is. */
  near?: () => Point;
  onChoose: (place: Place) => void;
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
        const found = await searchPlaces(words, near?.());
        setPlaces(found);
        setStatus(countOf(found));
      } catch {
        setPlaces([]);
        setStatus(failure);
      }
    });
  }

  function choose(place: Place) {
    setPlaces([]);
    setStatus("");
    onChoose(place);
  }

  return (
    <div className={styles.search}>
      <form role="search" onSubmit={search} className={styles.form}>
        <TextField
          label={label}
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
      <p className={styles.hint}>{hint}</p>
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
