"use client";

import type {
  ActivityDetails,
  ActivityStatus,
  PersonGoing,
} from "@curio/contracts";
import { IconLock } from "@tabler/icons-react";
import dynamic from "next/dynamic";
import { useId, useState, type ReactNode } from "react";
import { useNow } from "@/shared/now";
import { statusAt } from "@/shared/status";
import { Avatar } from "@/shared/ui/Avatar";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { VerifyFirst, type Standing } from "@/shared/ui/VerifyFirst";
import styles from "./ActivityPage.module.css";
import { ActivityPoster } from "./ActivityPoster";
import { JoinButton } from "./JoinButton";
import { LeaveButton } from "./LeaveButton";
import { MeetingPointCard } from "./MeetingPointCard";

const PlaceMap = dynamic(() => import("./PlaceMap"), { ssr: false });

/** Why nobody can join it any more. */
const CLOSED: Partial<Record<ActivityStatus, string>> = {
  in_progress: "This activity has started. Joining closes at the start time.",
  completed: "This activity has finished.",
  cancelled: "This activity was cancelled.",
};

/**
 * An activity's own page. Anyone who can see it gets what it is and the way to join (S10); the host
 * and the people going get exactly where to meet, who's going and the way to leave (S19). What each
 * of them may see is the database's to decide: the rest isn't in `activity`.
 */
export function ActivityPage({
  activity,
  viewerId,
  standing,
  readAt,
}: {
  activity: ActivityDetails;
  viewerId: string;
  standing: Standing;
  readAt: number;
}) {
  const now = useNow(readAt);
  const titleId = useId();
  const { id, title, description, exact_lat, exact_lng, going, has_joined } =
    activity;
  const status = statusAt(activity, now);
  const upcoming = !CLOSED[status];
  const over = status === "completed" || status === "cancelled";
  const takingPart = has_joined || activity.host_id === viewerId;
  // To someone taking part, an activity that has started is only that.
  const closed = !(takingPart && status === "in_progress") && CLOSED[status];

  return (
    <article tabIndex={-1} aria-labelledby={titleId} className={styles.page}>
      <div className={styles.poster}>
        <ActivityPoster
          activity={activity}
          titleId={titleId}
          onItsPage
          viewerId={viewerId}
          now={now}
        />
      </div>
      <div className={styles.rest}>
        {closed && <Banner tone="info">{closed}</Banner>}
        {upcoming && !takingPart && (
          <div className={styles.section}>
            <JoinButton
              activity={activity}
              viewerId={viewerId}
              standing={standing}
              now={now}
            />
            <p className={styles.later}>
              <IconLock aria-hidden="true" />
              Exact meeting point shown once you join
            </p>
            <AreaMap lat={activity.approx_lat} lng={activity.approx_lng} />
          </div>
        )}
        {has_joined && !over && standing !== "verified" && (
          <div className={styles.section}>
            <VerifyFirst
              standing={standing}
              title="Verify again to see the meeting point"
              next={`/activities/${id}`}
              level={2}
            >
              Your ID check no longer counts. You still have your place.
            </VerifyFirst>
          </div>
        )}
        {going && status !== "cancelled" && (
          <Section title="Meeting point">
            <MeetingPointCard
              point={
                exact_lat !== null && exact_lng !== null
                  ? { lat: exact_lat, lng: exact_lng }
                  : null
              }
              note={activity.meeting_note}
            />
          </Section>
        )}
        {description && (
          <Section title="About">
            <p dir="auto" className={styles.description}>
              {description}
            </p>
          </Section>
        )}
        {going && (
          <Section title="Who's going">
            <WhosGoing people={going} viewerId={viewerId} />
          </Section>
        )}
        {has_joined && upcoming && <LeaveButton id={id} title={title} />}
      </div>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId}>{title}</h2>
      {children}
    </section>
  );
}

/** Roughly where it is, once someone asks: a map takes half a megabyte. */
function AreaMap(point: { lat: number; lng: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        wide
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide the map" : "Show the area on a map"}
      </Button>
      {open && <PlaceMap point={point} />}
    </>
  );
}

function WhosGoing({
  people,
  viewerId,
}: {
  people: PersonGoing[];
  viewerId: string;
}) {
  if (people.length === 0) return <p>Nobody has joined yet.</p>;
  return (
    <ul className={styles.people}>
      {people.map(({ id, name, avatar_path }) => (
        <li key={id}>
          <Avatar photo={avatar_path} name={name ?? "?"} />
          <span>
            {/* Without a name, someone whose profile can't be seen. */}
            <bdi>{name ?? "Name not shown"}</bdi>
            {id === viewerId && " (you)"}
          </span>
        </li>
      ))}
    </ul>
  );
}
