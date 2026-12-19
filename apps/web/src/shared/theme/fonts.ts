import { Jersey_10, Pixelify_Sans } from "next/font/google";

// The pixel type every page uses, served by next/font from Curio itself: the browser never asks
// Google, and the CSP's font-src 'self' holds. tokens.css gives them their roles: Jersey 10 for
// headings, Pixelify Sans for labels and buttons. Latin covers Icelandic place names, so it's the
// only subset. Jersey 10 has one weight; Pixelify Sans is one variable file for all of its weights.
const jersey = Jersey_10({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-jersey",
});

const pixelify = Pixelify_Sans({
  subsets: ["latin"],
  variable: "--font-pixelify",
});

/** The classes that define both faces' variables, for the root element. */
export const pixelFonts = `${jersey.variable} ${pixelify.variable}`;
