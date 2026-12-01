import { IconRosetteDiscountCheck, IconShieldCheck } from "@tabler/icons-react";
import type { MyProfile } from "@/server/profile";
import { Avatar } from "@/shared/ui/Avatar";
import { ButtonLink } from "@/shared/ui/Button";
import { countryName, languageName } from "./names";
import styles from "./ProfileCard.module.css";

/** S30's badge, beside the name: ID verified, never colour alone (brief §5). */
function VerifiedBadge() {
  return (
    <p className={styles.badge}>
      <IconRosetteDiscountCheck aria-hidden="true" />
      ID verified
    </p>
  );
}

/** An age band in place of an age (brief §5). */
function AgeBandChip({ band }: { band: string }) {
  return <p className={styles.chip}>Age {band}</p>;
}

/** S30 Your profile: what others see of you, with Edit, and the ID check if it's still to do. */
export function ProfileCard({ profile }: { profile: MyProfile }) {
  const name = profile.displayName ?? "";
  return (
    <section className={styles.card}>
      <Avatar
        userId={profile.id}
        name={name}
        hasPhoto={profile.avatarPath !== null}
        size="large"
      />
      <h1 className={styles.name}>
        <bdi>{name}</bdi>
      </h1>
      <div className={styles.facts}>
        {profile.verified && <VerifiedBadge />}
        {profile.ageBand && <AgeBandChip band={profile.ageBand} />}
      </div>
      {profile.homeCountry && <p>From {countryName(profile.homeCountry)}</p>}
      {profile.languages.length > 0 && (
        <p>Speaks {profile.languages.map(languageName).join(", ")}</p>
      )}
      {profile.bio && (
        <p dir="auto" className={styles.bio}>
          {profile.bio}
        </p>
      )}
      <ButtonLink href="/profile/edit" variant="secondary">
        Edit profile
      </ButtonLink>
      {!profile.verified && (
        <div className={styles.verify}>
          <IconShieldCheck aria-hidden="true" />
          <p>Check your ID before you join or host an activity.</p>
          <ButtonLink href="/verify">Verify my ID</ButtonLink>
        </div>
      )}
    </section>
  );
}
