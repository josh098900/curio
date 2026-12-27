"use client";

import { useEffect, useId, useReducer, useRef, useState } from "react";
import { Button } from "@/shared/ui/Button";
import { useMotion, useStill } from "./motion";
import { Sprite } from "./pixel/Sprite";
import {
  arrivedLately,
  placesOf,
  STARTING_LIST,
  updatePlanList,
  type ListedPlan,
} from "./planList";
import { PosterCard } from "./PosterCard";
import { SAMPLE_CITY } from "./samples";
import styles from "./PlanBoard.module.css";

const TURN_EVERY_MS = 3200;
const LETTER_EVERY_MS = 45;
/** How long a plan someone has just joined stays lit. */
const JOINED_LIT_FOR_MS = 1300;

/**
 * Sample plans near the campfire. Someone joins one every few seconds and new ones arrive, until
 * the motion is paused or a plan is open; each opens as its card. The scene's speech bubbles
 * light up the plan they're about.
 */
export function PlanBoard({ className }: { className: string }) {
  const { bubble, setIcons } = useMotion();
  const [list, dispatch] = useReducer(updatePlanList, STARTING_LIST);
  const [openPlan, setOpenPlan] = useState<ListedPlan | null>(null);
  // Held still while a plan is open, so the row that opened it stays to take the focus back.
  const still = useStill() || openPlan !== null;
  const isTyping = list.typing !== null;
  const headingId = useId();

  useEffect(() => {
    setIcons(list.plans.map((plan) => plan.icon));
  }, [list.plans, setIcons]);

  useEffect(() => {
    if (still) return;
    const timer = setInterval(
      () => dispatch({ type: "turn", random: Math.random() }),
      TURN_EVERY_MS,
    );
    return () => clearInterval(timer);
  }, [still]);

  useEffect(() => {
    if (still || !isTyping) return;
    const timer = setInterval(
      () => dispatch({ type: "typeLetter" }),
      LETTER_EVERY_MS,
    );
    return () => clearInterval(timer);
  }, [still, isTyping]);

  useEffect(() => {
    if (!list.justJoined) return;
    const timer = setTimeout(
      () => dispatch({ type: "settle" }),
      JOINED_LIT_FOR_MS,
    );
    return () => clearTimeout(timer);
  }, [list.justJoined]);

  return (
    <div className={className}>
      <div className={styles.board}>
        <p className={styles.boardHead}>
          <span id={headingId}>Coming up near {SAMPLE_CITY}</span>
          <span>Examples</span>
        </p>
        <ul className={styles.rows} aria-labelledby={headingId}>
          {list.plans.map((plan, position) => (
            <li key={`${plan.title}-${plan.arrivedIn}`}>
              <PlanRow
                plan={plan}
                lettersShown={
                  list.typing?.title === plan.title
                    ? list.typing.lettersShown
                    : null
                }
                isNew={arrivedLately(plan, list.turn)}
                justJoined={list.justJoined === plan.title}
                talkedAbout={bubble === position}
                onOpen={() => setOpenPlan(plan)}
              />
            </li>
          ))}
        </ul>
      </div>
      <PlanDialog plan={openPlan} onClose={() => setOpenPlan(null)} />
    </div>
  );
}

function PlanRow({
  plan,
  lettersShown,
  isNew,
  justJoined,
  talkedAbout,
  onOpen,
}: {
  plan: ListedPlan;
  /** How much of its title has been typed in, or null when it's all there. */
  lettersShown: number | null;
  isNew: boolean;
  justJoined: boolean;
  /** Whether someone in the scene is talking about it. */
  talkedAbout: boolean;
  onOpen: () => void;
}) {
  const places = placesOf(plan);
  return (
    <button
      type="button"
      className={styles.row}
      data-talked-about={talkedAbout || undefined}
      onClick={onOpen}
    >
      <Sprite name={plan.icon} scale={4} />
      {/* The title being typed in is for the eye; the name stays whole. */}
      <span className={styles.rowTitle}>
        <span aria-hidden="true">
          {lettersShown === null
            ? plan.title
            : `${plan.title.slice(0, lettersShown)}_`}
        </span>
        <span className="visually-hidden">{plan.title},</span>
      </span>{" "}
      {isNew && <span className={styles.new}>New</span>}
      <span
        className={`${styles.counts} ${styles[places.kind]}`}
        data-changed={justJoined || undefined}
      >
        {places.text}
      </span>
    </button>
  );
}

/** A plan, open as its card. */
function PlanDialog({
  plan,
  onClose,
}: {
  plan: ListedPlan | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (plan) dialog.current?.showModal();
  }, [plan]);

  // A click on the backdrop lands on the dialog itself; Escape closes it natively.
  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
    >
      {plan && (
        <>
          <PosterCard plan={plan} city={SAMPLE_CITY} titleId={titleId} />
          <Button variant="secondary" onClick={() => dialog.current?.close()}>
            Close
          </Button>
        </>
      )}
    </dialog>
  );
}
