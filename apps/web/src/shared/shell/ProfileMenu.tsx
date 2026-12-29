"use client";

import { IconUser } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "../ui/Avatar";
import { Link } from "../ui/Link";
import styles from "./ProfileMenu.module.css";
import { SignOutButton, type SignOut } from "./SignOutButton";

/**
 * Desktop's profile menu: the person's photo and name, opening their profile and Sign out. A
 * disclosure button, closed by Escape, a press elsewhere, or going to the profile, as the frame
 * around the pages stays put. `signOut` is the auth feature's action, which the app's frame passes
 * in, since shared code imports no feature.
 */
export function ProfileMenu({
  photo,
  name,
  signOut,
}: {
  /** The profile's `avatar_path`. */
  photo: string | null;
  name: string;
  signOut: SignOut;
}) {
  const [open, setOpen] = useState(false);
  const menu = useId();
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    };
    const closeOnPressElsewhere = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOnPressElsewhere);
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOnPressElsewhere);
    };
  }, [open]);

  return (
    <div ref={box} className={styles.box}>
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={menu}
        onClick={() => setOpen(!open)}
        className={styles.toggle}
      >
        <Avatar photo={photo} name={name} />
        <bdi>{name}</bdi>
      </button>
      <ul id={menu} hidden={!open} className={styles.menu}>
        <li>
          <Link
            href="/profile"
            className={styles.item}
            onClick={() => setOpen(false)}
          >
            <IconUser aria-hidden="true" />
            Your profile
          </Link>
        </li>
        <li>
          <SignOutButton signOut={signOut} className={styles.item} />
        </li>
      </ul>
    </div>
  );
}
