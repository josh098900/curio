"use client";

import type { Plan } from "@curio/contracts";
import { IconCalendarEvent } from "@tabler/icons-react";
import { useId, useState } from "react";
import { useNow } from "@/shared/now";
import { isUpcoming, STATUS_NAMES, statusAt } from "@/shared/status";
import { clockTime, dayText, whenOf } from "@/shared/times";
import { StatusChip } from "@/shared/ui/Badges";
import { ButtonLink } from "@/shared/ui/Button";
import kinds from "@/shared/ui/categories.module.css";
import cover from "@/shared/ui/Cover.module.css";
import { Link } from "@/shared/ui/Link";
import { EmptyState } from "@/shared/ui/StateMessage";
import { VerifyFirst, type Standing } from "@/shared/ui/VerifyFirst";
import styles from "./YourPlans.module.css";

const TABS = ["Upcoming", "Past"] as const;
type Tab = (typeof TABS)[number];

/** S28: what the person is going to or hosts, to come and over (FR-ACT-07). */
export function YourPlans({
  plans,
  standing,
  readAt,
}: {
  /** Soonest first. */
  plans: Plan[];
  standing: Standing;
  readAt: number;
}) {
  const now = useNow(readAt);
  const [tab, setTab] = useState<Tab>("Upcoming");
  const id = useId();
  const isOver = ({ ends_at }: Plan) => Date.parse(ends_at) <= now;
  const shown =
    tab === "Upcoming"
      ? plans.filter((plan) => !isOver(plan))
      : plans.filter(isOver).reverse();

  return (
    <div className={styles.page}>
      <h1>Your plans</h1>
      {plans.length === 0 && standing !== "verified" ? (
        <div className={styles.message}>
          <VerifyFirst standing={standing} next="/plans" level={2}>
            Once you&apos;re verified, the things you join and host appear here.
          </VerifyFirst>
        </div>
      ) : (
        <>
          <PlansTabs id={id} shown={tab} onShow={setTab} />
          <div
            role="tabpanel"
            id={id}
            aria-labelledby={`${id}-${tab}`}
            className={styles.days}
          >
            {byDay(shown, now).map(([day, plans]) => (
              <section key={day}>
                <h2>{day}</h2>
                <ul>
                  {plans.map((plan) => (
                    <PlanRow key={plan.id} plan={plan} now={now} />
                  ))}
                </ul>
              </section>
            ))}
            {shown.length === 0 && <NothingIn tab={tab} />}
          </div>
        </>
      )}
    </div>
  );
}

/** Two tabs, one stop for the Tab key: the arrow keys move between them, and show what they land on. */
function PlansTabs({
  id,
  shown,
  onShow,
}: {
  /** The panel's id. */
  id: string;
  shown: Tab;
  onShow: (tab: Tab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Your plans"
      className={styles.tabs}
      onKeyDown={({ key, currentTarget }) => {
        if (key !== "ArrowLeft" && key !== "ArrowRight") return;
        onShow(shown === "Upcoming" ? "Past" : "Upcoming");
        currentTarget
          .querySelector<HTMLElement>('[aria-selected="false"]')
          ?.focus();
      }}
    >
      {TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          id={`${id}-${tab}`}
          aria-controls={id}
          aria-selected={tab === shown}
          tabIndex={tab === shown ? 0 : -1}
          onClick={() => onShow(tab)}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

function PlanRow({ plan, now }: { plan: Plan; now: number }) {
  const status = statusAt(plan, now);
  const statusName = STATUS_NAMES[status];
  return (
    <li className={`${styles.plan} ${kinds[plan.category]}`}>
      {/* Large, to find by eye; the line under the title says it in full. */}
      <p aria-hidden="true" className={styles.time}>
        {clockTime(plan.starts_at, plan.timezone)}
      </p>
      <div className={styles.what}>
        <h3 dir="auto">
          <Link href={`/activities/${plan.id}`} className={cover.link}>
            {plan.title}
          </Link>
        </h3>
        <p>{whenOf(plan)}</p>
        <p>
          <bdi>{plan.area_label}</bdi>, hosted by{" "}
          <bdi>
            {plan.hostel_name ?? (plan.hosting ? "you" : plan.host_name)}
          </bdi>
        </p>
        <p>{plan.joined_count} going</p>
      </div>
      <div className={styles.chips}>
        <StatusChip>{plan.hosting ? "Hosting" : "Joined"}</StatusChip>
        {statusName && <StatusChip>{statusName}</StatusChip>}
        {isUpcoming(status) && plan.time_changed && (
          <StatusChip>Time changed</StatusChip>
        )}
      </div>
    </li>
  );
}

function NothingIn({ tab }: { tab: Tab }) {
  return (
    <div className={styles.message}>
      {tab === "Upcoming" ? (
        <EmptyState
          level={2}
          icon={<IconCalendarEvent aria-hidden="true" />}
          title="Nothing planned yet"
          action={<ButtonLink href="/">Find something to do</ButtonLink>}
        >
          Things you join or host show up here, soonest first.
        </EmptyState>
      ) : (
        <EmptyState
          level={2}
          icon={<IconCalendarEvent aria-hidden="true" />}
          title="Nothing in the past"
        >
          What you join or host moves here once it ends.
        </EmptyState>
      )}
    </div>
  );
}

/** The plans under the day each is on, by the calendar where it is. */
function byDay(plans: Plan[], now: number): [string, Plan[]][] {
  const days = new Map<string, Plan[]>();
  for (const plan of plans) {
    const day = dayText(plan.starts_at, plan.timezone, now);
    days.set(day, [...(days.get(day) ?? []), plan]);
  }
  return [...days];
}
