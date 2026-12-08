"use client";

import { IconPlayerPause, IconPlayerPlay } from "@tabler/icons-react";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PlanIcon } from "./pixel/campScene";

type Motion = {
  paused: boolean;
  setPaused: (paused: boolean) => void;
  /** Which plan in the list a speech bubble in the scene shows: 0 to 2, or -1. */
  bubble: number;
  setBubble: (slot: number) => void;
  /** The icons of the plans in the list, which the speech bubbles show. */
  icons: PlanIcon[];
  setIcons: (icons: PlanIcon[]) => void;
};

const MotionContext = createContext<Motion>({
  paused: false,
  setPaused: () => {},
  bubble: -1,
  setBubble: () => {},
  icons: [],
  setIcons: () => {},
});

export const useMotion = () => useContext(MotionContext);

const REDUCE = "(prefers-reduced-motion: reduce)";

function onReduceChange(listener: () => void) {
  const query = matchMedia(REDUCE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Whether the device asks for reduced motion. The server assumes not; hydration corrects it. */
export function useReducedMotion() {
  return useSyncExternalStore(
    onReduceChange,
    () => matchMedia(REDUCE).matches,
    () => false,
  );
}

/** True while nothing on the page should move: paused, or reduced motion. */
export function useStill() {
  const reduced = useReducedMotion();
  const { paused } = useMotion();
  return reduced || paused;
}

/** Holds the landing page's motion state, for the pause button, the scene and the list. */
export function MotionScope({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const [paused, setPaused] = useState(false);
  const [bubble, setBubble] = useState(-1);
  const [icons, setIcons] = useState<PlanIcon[]>([]);
  const value = useMemo(
    () => ({ paused, setPaused, bubble, setBubble, icons, setIcons }),
    [paused, bubble, icons],
  );
  return (
    <MotionContext.Provider value={value}>
      <div className={className}>{children}</div>
    </MotionContext.Provider>
  );
}

/** Stops and restarts the scene and the list: motion that runs past five seconds needs one (WCAG 2.2.2). */
export function PauseButton({ className }: { className: string }) {
  const { paused, setPaused } = useMotion();
  return (
    <button
      type="button"
      className={className}
      onClick={() => setPaused(!paused)}
    >
      {paused ? (
        <IconPlayerPlay aria-hidden="true" />
      ) : (
        <IconPlayerPause aria-hidden="true" />
      )}
      {paused ? "Play scene" : "Pause scene"}
    </button>
  );
}
