"use client";

import { useRef, useState, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import styles from "./TearOffTabs.module.css";

const TAB_COUNT = 6;

// How far down a tab has been pulled, in screen pixels, when each thing happens.
const COUNTS_AS_A_DRAG = 3;
const STARTS_TO_RIP = 22;
const TEARS_OFF = 36;

type TabPointerEvent = PointerEvent<HTMLButtonElement>;

/**
 * A hostel noticeboard poster whose tabs tear off: drag one down, or press it. The focus passes
 * from a torn tab to the next, so it's never lost.
 */
export function TearOffTabs() {
  const [torn, setTorn] = useState<boolean[]>(() =>
    Array(TAB_COUNT).fill(false),
  );
  const drag = useRef<{ tab: number; startY: number; moved: boolean } | null>(
    null,
  );
  /** Whether the click about to arrive is the end of a drag. */
  const clickEndsDrag = useRef(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const allGone = useRef<HTMLParagraphElement>(null);

  function tear(tab: number) {
    const hadFocus = document.activeElement === tabs.current[tab];
    const nowTorn = torn.map((isTorn, other) => isTorn || other === tab);
    // Rendered at once, so the focus moves before another key press can arrive.
    flushSync(() => setTorn(nowTorn));
    if (!hadFocus) return;
    const nextAfter = nowTorn.indexOf(false, tab + 1);
    const next = nextAfter === -1 ? nowTorn.indexOf(false) : nextAfter;
    (next === -1 ? allGone.current : tabs.current[next])?.focus();
  }

  function letGo(button: HTMLButtonElement) {
    drag.current = null;
    button.style.removeProperty("--pull");
    delete button.dataset.dragging;
    delete button.dataset.ripping;
  }

  function startPulling(tab: number, event: TabPointerEvent) {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "";
    drag.current = { tab, startY: event.clientY, moved: false };
  }

  function pull(tab: number, event: TabPointerEvent) {
    const held = drag.current;
    if (held?.tab !== tab) return;
    const distance = Math.max(0, event.clientY - held.startY);
    if (distance > COUNTS_AS_A_DRAG) held.moved = true;
    if (distance > TEARS_OFF) {
      letGo(event.currentTarget);
      tear(tab);
      return;
    }
    event.currentTarget.style.setProperty("--pull", String(distance));
    if (distance > STARTS_TO_RIP) event.currentTarget.dataset.ripping = "";
  }

  function release(tab: number, event: TabPointerEvent) {
    if (drag.current?.tab !== tab) return;
    clickEndsDrag.current = drag.current.moved;
    letGo(event.currentTarget);
  }

  // A cancelled drag, unlike a released one, is followed by no click.
  function cancel(tab: number, event: TabPointerEvent) {
    if (drag.current?.tab === tab) letGo(event.currentTarget);
  }

  function press(tab: number) {
    // A drag that didn't go far enough springs back rather than tearing.
    if (clickEndsDrag.current) clickEndsDrag.current = false;
    else tear(tab);
  }

  return (
    <div className={styles.tabs} role="group" aria-label="Tear-off tabs">
      {torn.map((isTorn, tab) => (
        <div key={tab} className={styles.tabSlot}>
          <button
            ref={(button) => {
              tabs.current[tab] = button;
            }}
            type="button"
            className={`${styles.tab} ${tab % 2 ? styles.right : ""}`}
            data-torn={isTorn || undefined}
            disabled={isTorn}
            aria-hidden={isTorn || undefined}
            onClick={() => press(tab)}
            onPointerDown={(event) => startPulling(tab, event)}
            onPointerMove={(event) => pull(tab, event)}
            onPointerUp={(event) => release(tab, event)}
            onPointerCancel={(event) => cancel(tab, event)}
          >
            Glacier · Sat
            <span className="visually-hidden">
              , tab {tab + 1} of {TAB_COUNT}
            </span>
          </button>
        </div>
      ))}
      {torn.every(Boolean) && (
        <p ref={allGone} tabIndex={-1} className={styles.allGone}>
          All taken. More rides on Curio.
        </p>
      )}
    </div>
  );
}
