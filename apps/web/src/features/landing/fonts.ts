import { Jersey_10, Pixelify_Sans, Silkscreen } from "next/font/google";

// S01's pixel type, served by next/font from Curio itself: the browser never asks Google, and
// the CSP's font-src 'self' holds. Latin covers Icelandic place names, so it's the only subset.
const display = Jersey_10({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-camp-display",
});

const body = Pixelify_Sans({
  subsets: ["latin"],
  variable: "--font-camp-body",
});

const label = Silkscreen({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-camp-label",
});

export const campFonts = `${display.variable} ${body.variable} ${label.variable}`;
