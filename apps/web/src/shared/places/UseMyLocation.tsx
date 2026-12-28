"use client";

import type { Point } from "@curio/contracts";
import { IconCurrentLocation } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { Banner } from "../ui/Banner";
import { Button } from "../ui/Button";
import styles from "./UseMyLocation.module.css";

const BLOCKED =
  "Location is blocked for Curio. To allow it, change this site's location setting in your browser, or search for a place instead.";
const NOT_FOUND =
  "Your location couldn't be found. Try again, or search for a place instead.";

const LOCATION_OPTIONS = { timeout: 15_000, maximumAge: 5 * 60_000 };

/** To about 100 metres, which is all it takes to say what's near. */
const roughly = (degrees: number) => Number(degrees.toFixed(3));

/** Asks the device where it is, once the person has been told what that's for and who sees it. */
export function UseMyLocation({
  explanation,
  disabled = false,
  onFound,
}: {
  explanation: string;
  disabled?: boolean;
  onFound: (centre: Point) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [explaining, setExplaining] = useState(false);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function askForLocation() {
    const { state } = await navigator.permissions.query({
      name: "geolocation",
    });
    if (state === "prompt") setExplaining(!explaining);
    else locate();
  }

  function stopExplaining() {
    setExplaining(false);
    button.current?.focus();
  }

  function locate() {
    stopExplaining();
    setProblem(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // The picker this is in may have been closed while the device was looking.
        if (!button.current) return;
        setLocating(false);
        onFound({
          lat: roughly(coords.latitude),
          lng: roughly(coords.longitude),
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
    <div className={styles.location}>
      <Button
        ref={button}
        variant="secondary"
        wide
        disabled={disabled}
        icon={<IconCurrentLocation aria-hidden="true" />}
        aria-expanded={explaining}
        onClick={askForLocation}
      >
        Use my location
      </Button>
      {explaining && (
        <div className={styles.explanation}>
          <p>{explanation}</p>
          <p>Your browser will ask you next.</p>
          <div className={styles.answers}>
            <Button variant="secondary" onClick={locate}>
              Continue
            </Button>
            <Button variant="text" onClick={stopExplaining}>
              Not now
            </Button>
          </div>
        </div>
      )}
      <p role="status">{locating && "Finding where you are…"}</p>
      {problem && <Banner tone="error">{problem}</Banner>}
    </div>
  );
}
