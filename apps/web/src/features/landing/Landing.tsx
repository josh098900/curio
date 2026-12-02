import { IconCircleCheck } from "@tabler/icons-react";
import { SIGN_IN_PATH } from "@/shared/navigation";
import { Wordmark } from "@/shared/shell/Wordmark";
import { Banner } from "@/shared/ui/Banner";
import { ButtonLink } from "@/shared/ui/Button";
import { LegalLinks } from "@/shared/ui/LegalLinks";
import { Link } from "@/shared/ui/Link";
import { SampleCard } from "./SampleCard";
import styles from "./Landing.module.css";

const STEPS = [
  [
    "Verify your ID once.",
    "A photo ID and a selfie, checked by Stripe. It takes about two minutes.",
  ],
  [
    "See what's on near you.",
    "Walks, food, day trips and quiz nights, soonest first.",
  ],
  [
    "Tap Join and go.",
    "The meeting point and group chat appear once you've joined.",
  ],
];

/**
 * S01 Landing, for someone signed out: what Curio is, an example activity, how it works in three
 * steps, and the way in (FR-ACC-01). With `deleted`, it first says the account has been deleted;
 * deleting an account sends the person to /?deleted=1 (T46). Its links to the terms and privacy
 * notice are at the foot (NFR-PRI-02).
 */
export function Landing({ deleted }: { deleted: boolean }) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Wordmark />
        <Link href={SIGN_IN_PATH} className={styles.signIn}>
          Sign in
        </Link>
      </header>
      {deleted && (
        <Banner tone="info" icon={IconCircleCheck}>
          Your account has been deleted
        </Banner>
      )}
      <div className={styles.content}>
        <section className={styles.hero}>
          <h1 className={styles.title}>
            Find something to do tonight with other solo travellers
          </h1>
          <p className={styles.lead}>
            Small, in-person plans near you, posted by travellers and hostels.
            Everyone who joins or hosts has had their ID checked.
          </p>
          <div>
            <ButtonLink href={SIGN_IN_PATH}>Get started</ButtonLink>
          </div>
        </section>
        <div className={styles.sample}>
          <SampleCard />
        </div>
        <section aria-labelledby="how-it-works" className={styles.how}>
          <h2 id="how-it-works" className={styles.heading}>
            How it works
          </h2>
          <ol className={styles.steps}>
            {STEPS.map(([step, detail]) => (
              <li key={step}>
                <strong>{step}</strong> {detail}
              </li>
            ))}
          </ol>
        </section>
      </div>
      <footer className={styles.footer}>
        <p className={styles.tagline}>
          curio · for solo travellers 18 and over
        </p>
        <div className={styles.links}>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
