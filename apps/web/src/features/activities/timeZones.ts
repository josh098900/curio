import { isTimeZone, zonedTime } from "@curio/contracts";
import { useSyncExternalStore } from "react";

const neverChanges = () => () => {};

/** The device's time zone, or null on the server, which has only its own. */
export function useDeviceTimeZone(): string | null {
  return useSyncExternalStore(
    neverChanges,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => null,
  );
}

/** A time zone as people name it: Buenos Aires for America/Argentina/Buenos_Aires. */
export const cityOf = (timeZone: string) =>
  timeZone.split("/").at(-1)!.replaceAll("_", " ");

/**
 * Whether a local time, such as 2027-01-10T19:30, is a different moment in each of two zones. Names
 * alone can't say: one zone can have two, such as Asia/Kolkata and Asia/Calcutta.
 */
export const differAt = (localTime: string, one: string, other: string) =>
  momentIn(one, localTime) !== momentIn(other, localTime);

/** Whether the clocks in a zone skip a local time, on the night they go forward. */
export const isSkipped = (localTime: string, timeZone: string) =>
  momentIn(timeZone, localTime) === "skipped";

/** The moment, or `skipped` if the clocks skip it, or undefined if the time or zone isn't one. */
function momentIn(timeZone: string, localTime: string) {
  // An older browser may not know a zone the map gives.
  if (!isTimeZone(timeZone)) return undefined;
  const time = zonedTime(localTime, timeZone);
  return time === "skipped" ? time : time?.iso;
}
