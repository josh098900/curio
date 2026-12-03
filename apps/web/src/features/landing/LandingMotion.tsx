"use client";

import {
  IconBus,
  IconCheck,
  IconCoffee,
  IconMoon,
  IconMountain,
  IconPlayerPause,
  IconPlayerPlay,
  IconToolsKitchen2,
} from "@tabler/icons-react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/shared/ui/Button";
import { PosterCard } from "./PosterCard";
import {
  type Category,
  SAMPLE_CITY,
  SAMPLE_PEOPLE,
  SAMPLE_PLANS,
  type SamplePlan,
} from "./samples";
import categories from "./categories.module.css";
import styles from "./LandingMotion.module.css";

// A moon for going out, not a drink, so no one reads it as drinking only.
const CATEGORY_ICONS: Record<Category, typeof IconBus> = {
  going_out: IconMoon,
  food: IconToolsKitchen2,
  day_trips: IconBus,
  outdoors: IconMountain,
  chilled: IconCoffee,
};

// [what floats, its index in the samples, its depth]. Each spot's place and drift are in the CSS.
const SPOTS: ["plan" | "person", number, "near" | "mid" | "far"][] = [
  ["plan", 0, "near"],
  ["plan", 1, "mid"],
  ["plan", 2, "mid"],
  ["plan", 3, "near"],
  ["plan", 4, "near"],
  ["plan", 5, "mid"],
  ["person", 0, "far"],
  ["person", 1, "mid"],
  ["person", 2, "near"],
  ["person", 3, "far"],
  ["person", 4, "mid"],
  ["person", 5, "mid"],
  ["person", 6, "far"],
  ["person", 7, "near"],
  ["person", 8, "mid"],
  ["person", 9, "far"],
];

const Paused = createContext<[boolean, (paused: boolean) => void]>([
  false,
  () => {},
]);

/** Holds whether the landing page's motion is paused, for the pause button and the field. */
export function MotionScope({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const state = useState(false);
  return (
    <Paused.Provider value={state}>
      <div className={className} data-paused={state[0]}>
        {children}
      </div>
    </Paused.Provider>
  );
}

/** Stops and restarts the floating plans: motion that runs past five seconds needs one (WCAG 2.2.2). */
export function PauseButton() {
  const [paused, setPaused] = useContext(Paused);
  return (
    <button
      type="button"
      className={styles.pause}
      aria-label={paused ? "Play motion" : "Pause motion"}
      onClick={() => setPaused(!paused)}
    >
      {paused ? (
        <IconPlayerPlay aria-hidden="true" />
      ) : (
        <IconPlayerPause aria-hidden="true" />
      )}
    </button>
  );
}

/**
 * Sample plans and hosts floating round the headline, near ones sharp and far ones soft. They
 * settle in from the centre, drift slowly and lean away from a mouse pointer; a plan opens as its
 * poster card. The hosts are decoration, hidden from screen readers.
 */
export function PlanField() {
  const [paused] = useContext(Paused);
  const field = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<SamplePlan | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = field.current;
    const hero = el?.parentElement;
    if (
      !el ||
      !hero ||
      paused ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    let frame = 0;
    const lean = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const box = hero.getBoundingClientRect();
      const x = ((event.clientX - box.left) / box.width) * 2 - 1;
      const y = ((event.clientY - box.top) / box.height) * 2 - 1;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--mx", x.toFixed(3));
        el.style.setProperty("--my", y.toFixed(3));
      });
    };
    hero.addEventListener("pointermove", lean);
    return () => {
      hero.removeEventListener("pointermove", lean);
      cancelAnimationFrame(frame);
    };
  }, [paused]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return (
    <>
      <div ref={field} className={styles.field}>
        {SPOTS.map(([kind, index, depth], spot) => (
          <div
            key={spot}
            className={`${styles.item} ${styles[depth]} ${styles[`spot${spot}`]}`}
            aria-hidden={kind === "person" || undefined}
          >
            <div className={styles.float}>
              <div className={styles.depth}>
                {kind === "plan" ? (
                  <PlanChip plan={SAMPLE_PLANS[index]} onOpen={setOpen} />
                ) : (
                  <Person person={SAMPLE_PEOPLE[index]} />
                )}
              </div>
            </div>
          </div>
        ))}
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
    </>
  );
}

function PlanChip({
  plan,
  onOpen,
}: {
  plan: SamplePlan;
  onOpen: (plan: SamplePlan) => void;
}) {
  const Icon = CATEGORY_ICONS[plan.category];
  return (
    <button type="button" className={styles.chip} onClick={() => onOpen(plan)}>
      <span className={`${styles.disc} ${categories[plan.category]}`}>
        <Icon aria-hidden="true" />
      </span>
      <span className={styles.chipText}>
        <span>
          <span className={styles.chipTime}>{plan.time}</span> {plan.short}
        </span>
        <span className={styles.chipArea}>
          {plan.area}
          {plan.tomorrow && ", tomorrow"}
        </span>
      </span>
    </button>
  );
}

function Person({
  person: [initials, category],
}: {
  person: (typeof SAMPLE_PEOPLE)[number];
}) {
  return (
    <span className={`${styles.person} ${categories[category]}`}>
      {initials}
      <span className={styles.tick}>
        <IconCheck />
      </span>
    </span>
  );
}
