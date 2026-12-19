"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Link } from "../ui/Link";
import { PixelIcon, type PixelIconName } from "../ui/pixel";
import styles from "./Nav.module.css";
import { TopBar } from "./TopBar";
import { Wordmark } from "./Wordmark";

/** The four destinations, the same on phones, on desktop and in the iOS app. */
const destinations: { href: string; label: string; icon: PixelIconName }[] = [
  { href: "/", label: "Discover", icon: "compass" },
  { href: "/create", label: "Create", icon: "create" },
  { href: "/plans", label: "Plans", icon: "plans" },
  { href: "/profile", label: "Profile", icon: "profile" },
];

function isCurrent(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** The destinations, each an icon with its word; the current one is marked for screen readers. */
function Destinations({ className }: { className: string }) {
  const pathname = usePathname();
  return (
    <ul className={className}>
      {destinations.map(({ href, label, icon }) => (
        <li key={href}>
          <Link
            href={href}
            aria-current={isCurrent(pathname, href) ? "page" : undefined}
            className={styles.link}
          >
            <span className={styles.mark}>
              <PixelIcon name={icon} />
            </span>
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The top bar. On phones, the wordmark alone, scrolling away with the page; on desktop it stays,
 * with the four destinations, the notifications bell and the profile menu.
 */
export function TopNav({ profileMenu }: { profileMenu?: ReactNode }) {
  return (
    <TopBar sticky>
      <Wordmark />
      <nav aria-label="Main" className={styles.desktop}>
        <Destinations className={styles.topList} />
      </nav>
      <Link href="/notifications" className={styles.bell}>
        <PixelIcon name="bell" />
        <span className="visually-hidden">Notifications</span>
      </Link>
      {profileMenu && <div className={styles.desktop}>{profileMenu}</div>}
    </TopBar>
  );
}

/** Phones: the bottom tab bar. */
export function BottomNav() {
  return (
    <nav aria-label="Main" className={styles.bottom}>
      <Destinations className={styles.bottomList} />
    </nav>
  );
}
