import { Link } from "./Link";
import type { ComponentProps, ReactNode } from "react";
import styles from "./Button.module.css";

type Variant = "primary" | "secondary" | "destructive" | "text";

type Look = {
  /** One primary button per screen; the rest are quiet fills, outlines or plain text. */
  variant?: Variant;
  /** An icon goes beside the words. Alone, the button needs an `aria-label`. */
  icon?: ReactNode;
  /** Full width, as on S56. */
  wide?: boolean;
  children: ReactNode;
};

function classes(variant: Variant, wide?: boolean) {
  return [styles.button, styles[variant], wide && styles.wide]
    .filter(Boolean)
    .join(" ");
}

/** A button. */
export function Button({
  variant = "primary",
  icon,
  wide,
  children,
  ...props
}: Look & Omit<ComponentProps<"button">, "children">) {
  return (
    <button type="button" {...props} className={classes(variant, wide)}>
      {icon}
      {children}
    </button>
  );
}

/**
 * A link that looks like a button, for actions that go somewhere. `reload` makes it a plain link,
 * which the browser loads as a new page, for a route that sends it on to another site, such as
 * Google's sign-in: Next's own navigation would fetch the route in the background instead. `newTab`
 * is for another site, which isn't told where the link was.
 */
export function ButtonLink({
  variant = "primary",
  icon,
  wide,
  children,
  href,
  reload,
  newTab,
}: Look & { href: string; reload?: boolean; newTab?: boolean }) {
  const Anchor = reload || newTab ? "a" : Link;
  return (
    <Anchor
      href={href}
      className={classes(variant, wide)}
      {...(newTab && { target: "_blank", rel: "noopener noreferrer" })}
    >
      {icon}
      {children}
    </Anchor>
  );
}
