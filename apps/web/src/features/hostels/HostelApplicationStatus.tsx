import type { HostelApplication } from "@curio/contracts";
import { IconBuildingStore, IconClock, IconCircleX } from "@tabler/icons-react";
import { countryName } from "@/shared/names";
import { longDate } from "@/shared/times";
import { ButtonLink } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/StateMessage";
import styles from "./HostelApplicationStatus.module.css";

/**
 * S41: where someone's application to register a hostel stands, and what they sent (FR-HOS-01).
 * Nothing in it can change while it waits: a rejected one is put right and sent again.
 */
export function HostelApplicationStatus({
  application,
}: {
  application: HostelApplication;
}) {
  return (
    <div className={styles.stack}>
      <section className={styles.panel}>
        <h1 className={styles.title}>Hostel application</h1>
        <Standing {...application} />
      </section>
      <section className={styles.panel}>
        <h2 className={styles.section}>Your application</h2>
        <p>
          Submitted on {longDate(application.created_at, application.timezone)}
        </p>
        <dl className={styles.details}>
          <dt>Hostel name</dt>
          <dd dir="auto">{application.name}</dd>
          <dt>Address</dt>
          <dd dir="auto">{application.address}</dd>
          <dt>City</dt>
          <dd dir="auto">{application.city}</dd>
          <dt>Country</dt>
          <dd>{countryName(application.country)}</dd>
          <dt>Website</dt>
          <dd>{application.website ?? "Not given"}</dd>
          <dt>Contact email</dt>
          <dd>{application.contact_email}</dd>
          <dt>Contact phone</dt>
          <dd>{application.contact_phone ?? "Not given"}</dd>
          <dt>Your role</dt>
          <dd dir="auto">{application.applicant_role}</dd>
        </dl>
      </section>
    </div>
  );
}

function Standing({ status, name }: HostelApplication) {
  switch (status) {
    case "pending":
      return (
        <EmptyState
          level={2}
          icon={<IconClock aria-hidden="true" />}
          title="Waiting for review"
        >
          An admin checks every application. Come back here to see the answer.
          Until then, you can&apos;t post events as the hostel.
        </EmptyState>
      );
    case "approved":
      return (
        <EmptyState
          level={2}
          icon={<IconBuildingStore aria-hidden="true" />}
          title="Approved"
        >
          <bdi>{name}</bdi> is now a verified hostel on Curio.
        </EmptyState>
      );
    case "rejected":
      return (
        <EmptyState
          level={2}
          icon={<IconCircleX aria-hidden="true" />}
          tone="error"
          title="Not approved"
          action={
            <ButtonLink href="/profile/hostel/apply">Apply again</ButtonLink>
          }
        >
          You can apply again once the details are sorted. They&apos;re filled
          in, ready to change.
        </EmptyState>
      );
  }
}
