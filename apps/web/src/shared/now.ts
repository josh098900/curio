import { useSyncExternalStore } from "react";

const MINUTE = 60 * 1000;

function everyMinute(onChange: () => void) {
  const timer = setInterval(onChange, MINUTE);
  return () => clearInterval(timer);
}

const thisMinute = () => Math.floor(Date.now() / MINUTE) * MINUTE;

/** The time to the minute, kept up to date. `served` is the server's, until the page is running. */
export const useNow = (served: number) =>
  useSyncExternalStore(everyMinute, thisMinute, () => served);
