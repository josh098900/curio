import { IconShieldCheck } from "@tabler/icons-react";
import type { MyProfile } from "@/server/profile";
import { Avatar } from "@/shared/ui/Avatar";
import { ButtonLink } from "@/shared/ui/Button";
import { PixelIcon } from "@/shared/ui/pixel";
import { countryName, languageName } from "./names";
import styles from "./ProfileCard.module.css";

/** S30's badge, beside the name: ID verified, in words as well as its tick. */
function VerifiedBadge() {
  return (
    <p className={styles.chip}>
      <span className={styles.tick}>
        <PixelIcon name="tick" />
      </span>
      ID verified
    </p>
  );
}

/** An age band in place of an age. */
function AgeBandChip({ band }: { band: string }) {
  return <p className={styles.chip}>Age {band}</p>;
}

/** S30 Your profile: what others see of you, with Edit, and the ID check if it's still to do. */
export function ProfileCard({ profile }: { profile: MyProfile }) {
  const name = profile.displayName ?? "";
  return (
    <div className={styles.stack}>
      <section className={styles.card}>
        <div className={styles.head}>
          <Avatar photo={profile.avatarPath} name={name} size="large" />
          <div className={styles.who}>
            <h1 className={styles.name}>
              <bdi>{name}</bdi>
            </h1>
            <div className={styles.facts}>
              {profile.verified && <VerifiedBadge />}
              {profile.ageBand && <AgeBandChip band={profile.ageBand} />}
            </div>
          </div>
        </div>
        {(profile.homeCountry || profile.languages.length > 0) && (
          <div>
            {profile.homeCountry && (
              <p>From {countryName(profile.homeCountry)}</p>
            )}
            {profile.languages.length > 0 && (
              <p>Speaks {profile.languages.map(languageName).join(", ")}</p>
            )}
          </div>
        )}
        {profile.bio && (
          <p dir="auto" className={styles.bio}>
            {profile.bio}
          </p>
        )}
        <ButtonLink href="/profile/edit" variant="secondary">
          Edit profile
        </ButtonLink>
      </section>
      {!profile.verified && (
        <section className={styles.verify}>
          <IconShieldCheck aria-hidden="true" className={styles.shield} />
          <p>Check your ID before you join or host an activity.</p>
          <ButtonLink href="/verify">Verify my ID</ButtonLink>
        </section>
      )}
    </div>
  );
}
