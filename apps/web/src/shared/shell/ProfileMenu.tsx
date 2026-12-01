"use client";

import { IconUser } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "../ui/Avatar";
import { Link } from "../ui/Link";
import styles from "./ProfileMenu.module.css";
import { SignOutButton } from "./SignOutButton";

/**
 * Desktop's profile menu (brief §4): the person's photo and name, opening their profile and Sign
 * out. A disclosure button, which Escape and a click elsewhere close. `signOut` is the auth
 * feature's action, which the app's frame passes in, since shared code imports no feature.
 */
export function ProfileMenu({
  userId,
  name,
  hasPhoto,
  signOut,
}: {
  userId: string;
  name: string;
  hasPhoto: boolean;
  signOut: () => Promise<{ ok: boolean; message?: string } | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const menu = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !box.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [open]);

  return (
    <div ref={box} className={styles.box}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menu}
        onClick={() => setOpen(!open)}
        className={styles.toggle}
      >
        <Avatar userId={userId} name={name} hasPhoto={hasPhoto} />
        <bdi>{name}</bdi>
      </button>
      <ul id={menu} hidden={!open} className={styles.menu}>
        <li>
          <Link href="/profile" className={styles.item}>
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
