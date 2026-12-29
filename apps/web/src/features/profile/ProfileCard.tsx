import { ERROR_MESSAGES } from "@curio/contracts";
import {
  IconBuildingStore,
  IconChevronRight,
  IconShieldCheck,
} from "@tabler/icons-react";
import type { MyProfile } from "@/server/profile";
import { Avatar } from "@/shared/ui/Avatar";
import { AgeBandChip, VerifiedBadge } from "@/shared/ui/Badges";
import { ButtonLink } from "@/shared/ui/Button";
import { Link } from "@/shared/ui/Link";
import { countryName, languageName } from "@/shared/names";
import styles from "./ProfileCard.module.css";

/** S30 Your profile: what others see of you, with Edit, the ID check if it's still to do or was
 * refused for good, and the way to register a hostel. */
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
          {profile.refused ? (
            <p>
              {ERROR_MESSAGES.VERIFICATION_FINAL}.{" "}
              <Link href="/verify">See why</Link>
            </p>
          ) : (
            <>
              <p>Check your ID before you join or host an activity.</p>
              <ButtonLink href="/verify">Verify my ID</ButtonLink>
            </>
          )}
        </section>
      )}
      {/* It opens the application instead, once there is one. */}
      <Link href="/profile/hostel" className={styles.row}>
        <IconBuildingStore aria-hidden="true" />
        <span>
          Register a hostel
          <span className={styles.quiet}>For hostel staff</span>
        </span>
        <IconChevronRight aria-hidden="true" />
      </Link>
    </div>
  );
}
