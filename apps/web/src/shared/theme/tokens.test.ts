// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Reads the theme as shipped, so a colour change that breaks contrast fails here before axe sees it.
const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
// A theme file without the night block fails here, rather than checking the day colours twice.
const [dayPart, nightPart] = css.split(
  "@media (prefers-color-scheme: dark)",
) as [string, string];

function colours(block: string) {
  const found: Record<string, string> = {};
  for (const [, name, hex] of block.matchAll(
    /--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi,
  ))
    found[name] = hex;
  return found;
}

const day = colours(dayPart);
// The night theme overrides some roles; the rest, such as the category colours, are shared.
const night = { ...day, ...colours(nightPart) };

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const CATEGORIES = ["going-out", "food", "day-trips", "outdoors", "chilled"];

// [foreground, background]: text needs 4.5:1; large text, icons, borders and the focus ring 3:1.
const TEXT = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "well"],
  ["text", "tint"],
  ["text2", "bg"],
  ["text2", "surface"],
  ["text2", "well"],
  ["on-accent", "accent"],
  ["on-tint", "tint"],
  ["err", "bg"],
  ["err", "surface"],
  ["on-err", "err"],
  ["warn", "bg"],
  ["warn", "surface"],
  ["on-toast", "toast"],
  ...CATEGORIES.map((c) => [`on-cat-${c}`, `cat-${c}`]),
  // The landing page's campfire, the same in both themes.
  ...["camp-text", "camp-text2", "camp-text3", "camp-gold"].flatMap((fg) =>
    ["camp-ink", "camp-sky", "camp-wood", "camp-wood-deep"].map((bg) => [
      fg,
      bg,
    ]),
  ),
  ["camp-text", "camp-ground"],
  ["camp-mint", "camp-wood"],
  ["camp-mint", "camp-wood-deep"],
  ["camp-muted", "camp-wood"],
  ["camp-muted", "camp-wood-deep"],
  ["on-camp-flame", "camp-flame"],
  ["on-camp-rose", "camp-rose"],
  ...["camp-note-text", "camp-note-text2"].flatMap((fg) =>
    [
      "camp-paper",
      "camp-note-1",
      "camp-note-2",
      "camp-note-3",
      "camp-note-4",
    ].map((bg) => [fg, bg]),
  ),
  ["camp-note-accent", "camp-paper"],
  // A count that has just changed, the button under the pointer and Sign in under it.
  ["camp-mint", "camp-wood-edge"],
  ["camp-gold", "camp-wood-edge"],
  ["camp-muted", "camp-wood-edge"],
  ["on-camp-flame", "camp-flame-light"],
  ["camp-wood-edge", "camp-text"],
];
const NON_TEXT = [
  ["text3", "bg"],
  ["input", "bg"],
  ["input", "surface"],
  ["focus", "bg"],
  ["focus", "surface"],
  ["verified", "bg"],
  ["verified", "surface"],
  ["on-verified", "verified"],
];

describe.each([
  ["day", day],
  ["night", night],
])("NF-A11Y-03 the %s theme's contrast", (_, theme: Record<string, string>) => {
  test.each(TEXT)("text %s on %s is at least 4.5:1", (fg, bg) => {
    expect(theme[fg], `--${fg} is a hex colour`).toMatch(/^#/);
    expect(theme[bg], `--${bg} is a hex colour`).toMatch(/^#/);
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(4.5);
  });

  test.each(NON_TEXT)("%s on %s is at least 3:1", (fg, bg) => {
    expect(theme[fg], `--${fg} is a hex colour`).toMatch(/^#/);
    expect(theme[bg], `--${bg} is a hex colour`).toMatch(/^#/);
    expect(contrast(theme[fg], theme[bg])).toBeGreaterThanOrEqual(3);
  });
});
