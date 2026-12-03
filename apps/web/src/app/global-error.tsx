"use client";

import "@/shared/theme/tokens.css";
import "@/shared/theme/base.css";
import type { ComponentProps } from "react";
import SomethingWentWrong from "./error";

/** S54 when the root layout itself fails, so it brings its own page and theme. */
export default function GlobalError(
  props: ComponentProps<typeof SomethingWentWrong>,
) {
  return (
    <html lang="en-GB">
      <body>
        <SomethingWentWrong {...props} />
      </body>
    </html>
  );
}
