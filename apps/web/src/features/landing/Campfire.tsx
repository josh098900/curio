"use client";

import {
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { Button } from "@/shared/ui/Button";
import { useMotion, useReducedMotion, useStill } from "./motion";
import { CampScene } from "./pixel/campScene";
import { Sprite } from "./pixel/Sprite";
import { onFrame } from "./pixel/ticker";
import { PosterCard } from "./PosterCard";
import { SAMPLE_CITY, SAMPLE_PLANS, type SamplePlan } from "./samples";
import styles from "./Campfire.module.css";

// The moment drawn when nothing moves: the newcomer is sitting by the fire, the van has gone.
const STILL_AT = 20;

/** The campfire scene behind the hero, hidden from screen readers. */
export function CampfireScene({ className }: { className: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<CampScene | null>(null);
  const time = useRef(STILL_AT);
  const { setBubble, icons } = useMotion();
  const still = useStill();
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = canvas.current;
    const context = el?.getContext("2d");
    if (!el || !context) return;
    const camp = new CampScene(el, context);
    camp.onBubble = setBubble;
    scene.current = camp;
    // Phones get bigger art pixels and the fire in the middle.
    const fit = () => {
      const narrow = el.getBoundingClientRect().width < 760;
      if (camp.resize(narrow ? 3 : 4, narrow ? 0.5 : 0.72))
        camp.draw(time.current);
    };
    fit();
    const sized = new ResizeObserver(fit);
    sized.observe(el);
    return () => {
      sized.disconnect();
      scene.current = null;
    };
  }, [setBubble]);

  useEffect(() => {
    if (scene.current && icons.length) scene.current.icons = icons;
  }, [icons]);

  useEffect(() => {
    const el = canvas.current;
    const camp = scene.current;
    if (!el || !camp) return;
    if (reduced) {
      time.current = STILL_AT;
      camp.draw(STILL_AT);
      return;
    }
    // Paused, the last frame stays.
    if (still) return;
    let onScreen = true;
    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
    });
    visible.observe(el);
    let last = 0;
    let waited = 0;
    const stop = onFrame((now) => {
      const step = last ? Math.min(100, now - last) : 16;
      last = now;
      if (!onScreen) return;
      // About 25 frames a second, which pixel art needs and which costs less.
      waited += step;
      if (waited < 40) return;
      time.current += waited / 1000;
      waited = 0;
      camp.draw(time.current);
    });
    return () => {
      stop();
      visible.disconnect();
    };
  }, [still, reduced]);

  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}

type Row = SamplePlan & { addedAt: number };
type Board = {
  rows: Row[];
  tick: number;
  next: number;
  flash: string | null;
  typing: { title: string; shown: number } | null;
};

const fresh = (plan: SamplePlan, addedAt = -10): Row => ({ ...plan, addedAt });

const FIRST = [1, 2, 0].map((i) => fresh(SAMPLE_PLANS[i]));

// Every few seconds someone joins a plan, and every fourth time a new plan arrives and is typed
// in. `random` picks whose plan, so the reducer stays pure.
function update(
  board: Board,
  action:
    { type: "tick"; random: number } | { type: "type" } | { type: "settle" },
): Board {
  if (action.type === "settle") return { ...board, flash: null };
  if (action.type === "type") {
    if (!board.typing) return board;
    const shown = board.typing.shown + 1;
    return {
      ...board,
      typing:
        shown > board.typing.title.length ? null : { ...board.typing, shown },
    };
  }
  if (board.typing) return board;
  const tick = board.tick + 1;
  if (tick % 4 === 0) {
    const listed = new Set(board.rows.map((row) => row.title));
    let next = board.next;
    while (listed.has(SAMPLE_PLANS[next % SAMPLE_PLANS.length].title)) next++;
    const plan = SAMPLE_PLANS[next % SAMPLE_PLANS.length];
    return {
      ...board,
      tick,
      next: next + 1,
      rows: [fresh(plan, tick), ...board.rows.slice(0, 2)],
      typing: { title: plan.title, shown: 0 },
    };
  }
  const open = board.rows.filter((row) => row.spacesLeft > 0);
  if (!open.length) return { ...board, tick };
  const joined = open[Math.floor(action.random * open.length)];
  return {
    ...board,
    tick,
    flash: joined.title,
    rows: board.rows.map((row) =>
      row === joined
        ? { ...row, going: row.going + 1, spacesLeft: row.spacesLeft - 1 }
        : row,
    ),
  };
}

function countsOf({ going, spacesLeft }: Row) {
  if (spacesLeft === 0) return { text: "Full", kind: "full" } as const;
  if (spacesLeft <= 2)
    return {
      text: `${spacesLeft} ${spacesLeft === 1 ? "space" : "spaces"} left`,
      kind: "spaces",
    } as const;
  return { text: `${going} going`, kind: "going" } as const;
}

/**
 * Sample plans near the campfire. Someone joins one every few seconds and new ones arrive, until
 * the motion is paused or a plan is open; each opens as its card. The scene's speech bubbles
 * light up the plan they're about.
 */
export function PlanBoard({ className }: { className: string }) {
  const { bubble, setIcons } = useMotion();
  const [board, dispatch] = useReducer(update, {
    rows: FIRST,
    tick: 0,
    next: 3,
    flash: null,
    typing: null,
  });
  const [open, setOpen] = useState<Row | null>(null);
  // Held still while a plan is open, so the row that opened it stays to take the focus back.
  const still = useStill() || open !== null;
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const headingId = useId();

  useEffect(() => {
    setIcons(board.rows.map((row) => row.icon));
  }, [board.rows, setIcons]);

  useEffect(() => {
    if (still) return;
    const timer = setInterval(
      () => dispatch({ type: "tick", random: Math.random() }),
      3200,
    );
    return () => clearInterval(timer);
  }, [still]);

  const typing = board.typing !== null;
  useEffect(() => {
    if (still || !typing) return;
    const timer = setInterval(() => dispatch({ type: "type" }), 45);
    return () => clearInterval(timer);
  }, [still, typing]);

  useEffect(() => {
    if (!board.flash) return;
    const timer = setTimeout(() => dispatch({ type: "settle" }), 1300);
    return () => clearTimeout(timer);
  }, [board.flash]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return (
    <div className={className}>
      <div className={styles.board}>
        <p className={styles.boardHead}>
          <span id={headingId}>Coming up near {SAMPLE_CITY}</span>
          <span>Examples</span>
        </p>
        <ul className={styles.rows} aria-labelledby={headingId}>
          {board.rows.map((row, i) => {
            const counts = countsOf(row);
            const title =
              board.typing?.title === row.title
                ? `${row.title.slice(0, board.typing.shown)}_`
                : row.title;
            return (
              <li key={`${row.title}-${row.addedAt}`}>
                <button
                  type="button"
                  className={styles.row}
                  data-talked-about={bubble === i || undefined}
                  onClick={() => setOpen(row)}
                >
                  <Sprite name={row.icon} scale={4} />
                  {/* The title being typed in is for the eye; the name stays whole. */}
                  <span className={styles.rowTitle}>
                    <span aria-hidden="true">{title}</span>
                    <span className="visually-hidden">{row.title},</span>
                  </span>{" "}
                  {board.tick - row.addedAt < 3 && (
                    <span className={styles.new}>New</span>
                  )}
                  <span
                    className={`${styles.counts} ${styles[counts.kind]}`}
                    data-changed={board.flash === row.title || undefined}
                  >
                    {counts.text}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {/* A click on the backdrop lands on the dialog itself; Escape closes it natively. */}
      <dialog
        ref={dialog}
        className={styles.sheet}
        aria-labelledby={titleId}
        onClose={() => setOpen(null)}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        {open && (
          <>
            <PosterCard plan={open} city={SAMPLE_CITY} titleId={titleId} />
            <Button variant="secondary" onClick={() => dialog.current?.close()}>
              Close
            </Button>
          </>
        )}
      </dialog>
    </div>
  );
}

const TABS = 6;

/**
 * A hostel noticeboard poster whose tabs tear off: drag one down, or press it. The focus passes
 * from a torn tab to the next, so it's never lost.
 */
export function TearOffTabs() {
  const [torn, setTorn] = useState<boolean[]>(() => Array(TABS).fill(false));
  const drag = useRef<{ tab: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const allGone = useRef<HTMLParagraphElement>(null);

  const tear = (tab: number) => {
    const focused = document.activeElement === tabs.current[tab];
    const after = torn.map((gone, i) => gone || i === tab);
    // Rendered at once, so the focus moves before another key press can arrive.
    flushSync(() => setTorn(after));
    if (!focused) return;
    const next =
      [...after.keys()].find((i) => !after[i] && i > tab) ??
      after.findIndex((gone) => !gone);
    (next >= 0 ? tabs.current[next] : allGone.current)?.focus();
  };

  const release = (el: HTMLButtonElement) => {
    dragged.current = drag.current?.moved ?? false;
    drag.current = null;
    el.style.removeProperty("--pull");
    delete el.dataset.dragging;
    delete el.dataset.ripping;
  };

  const pull = (tab: number) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { tab, y: event.clientY, moved: false };
      event.currentTarget.dataset.dragging = "";
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const held = drag.current;
      if (!held || held.tab !== tab) return;
      const distance = Math.max(0, event.clientY - held.y);
      if (distance > 3) held.moved = true;
      if (distance > 36) {
        release(event.currentTarget);
        // A torn tab gets no click to clear this.
        dragged.current = false;
        tear(tab);
        return;
      }
      event.currentTarget.style.setProperty("--pull", String(distance));
      if (distance > 22) event.currentTarget.dataset.ripping = "";
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      if (drag.current?.tab === tab) release(event.currentTarget);
    },
    onPointerCancel(event: PointerEvent<HTMLButtonElement>) {
      if (drag.current?.tab === tab) release(event.currentTarget);
    },
  });

  return (
    <div className={styles.tabs} role="group" aria-label="Tear-off tabs">
      {torn.map((gone, i) => (
        <div key={i} className={styles.tabSlot}>
          <button
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            className={`${styles.tab} ${i % 2 ? styles.right : ""}`}
            data-torn={gone || undefined}
            disabled={gone}
            aria-hidden={gone || undefined}
            onClick={() => {
              // A drag that didn't go far enough springs back rather than tearing.
              if (dragged.current) {
                dragged.current = false;
                return;
              }
              tear(i);
            }}
            {...pull(i)}
          >
            Glacier · Sat
            <span className="visually-hidden">
              , tab {i + 1} of {TABS}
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
