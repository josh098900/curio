import { useSyncExternalStore } from "react";
import { vi } from "vitest";

// What jsdom or a page rendered without Next leaves out.

const push = history.pushState;
history.pushState = (...entry) => {
  push.apply(history, entry);
  dispatchEvent(new Event("pushstate"));
};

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
  const moves = ["pushstate", "popstate"];
  moves.forEach((move) => addEventListener(move, onChange));
  return () => moves.forEach((move) => removeEventListener(move, onChange));
}

/** Goes nowhere: a page rendered without Next has no router. */
export const useRouter = () => ({ refresh() {} });

/** A screen whose width a media query such as (min-width: 900px) matches, or doesn't. */
export function stubScreen({ wide }: { wide: boolean }) {
  vi.stubGlobal("matchMedia", () => ({
    matches: wide,
    addEventListener() {},
    removeEventListener() {},
  }));
}

/** Opens and closes a dialog as a browser does, less keeping the focus inside it. */
export function stubDialogs() {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}
