import { PAL } from "@/shared/ui/sprites";

// The sprites' palette, by name, for what the scene draws without a sprite.
export const INK = PAL.k;
export const WHITE = PAL.w;
export const YELLOW = PAL.y;
export const ORANGE = PAL.o;

const channelsOf = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/** The colour `share` of the way from one hex colour to another. */
export function mixColours(from: string, to: string, share: number) {
  const target = channelsOf(to);
  const mixed = channelsOf(from).map((value, channel) =>
    Math.round(value + (target[channel] - value) * share)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("")}`;
}
