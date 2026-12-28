import { useSyncExternalStore } from "react";
import { vi } from "vitest";

// What jsdom or a page rendered without Next leaves out.

/** Follows the address when a page pushes to it or goes back, as Next's own useSearchParams does. */
export function useSearchParams() {
  const search = useSyncExternalStore(
    followAddress,
    () => location.search,
    () => location.search,
  );
  return new URLSearchParams(search);
}

function followAddress(onChange: () => void) {
  const push = history.pushState;
  history.pushState = (...entry) => {
    push.apply(history, entry);
    onChange();
  };
  addEventListener("popstate", onChange);
  return () => {
    history.pushState = push;
    removeEventListener("popstate", onChange);
  };
}

/** A screen whose width a media query such as (min-width: 900px) matches, or doesn't. */
export function stubScreen({ wide }: { wide: boolean }) {
  vi.stubGlobal("matchMedia", () => ({
    matches: wide,
    addEventListener() {},
    removeEventListener() {},
  }));
}
