import { IconCircleCheck } from "@tabler/icons-react";
import { SIGN_IN_PATH } from "@/shared/navigation";
import { Wordmark } from "@/shared/shell/Wordmark";
import { Banner } from "@/shared/ui/Banner";
import { ButtonLink } from "@/shared/ui/Button";
import { LegalLinks } from "@/shared/ui/LegalLinks";
import { MotionScope, PauseButton, PlanField } from "./LandingMotion";
import { PosterCard } from "./PosterCard";
import { SAMPLE_CITY, SAMPLE_PLANS } from "./samples";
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
 * S01 Landing, for someone signed out: what Curio is, sample plans floating round it that open as
 * cards, how it works in three steps beside one example card, and the way in (FR-ACC-01). With
 * `deleted`, it first says the account has been deleted; deleting an account sends the person to
 * /?deleted=1 (T46). Its links to the terms and privacy notice are at the foot (NFR-PRI-02).
 */
export function Landing({ deleted }: { deleted: boolean }) {
  return (
    <MotionScope className={styles.page}>
      <header className={styles.header}>
        <Wordmark />
        <PauseButton />
        <ButtonLink variant="secondary" href={SIGN_IN_PATH}>
          Sign in
        </ButtonLink>
      </header>
      <section aria-labelledby="landing-title" className={styles.hero}>
        <div className={styles.copy}>
          {deleted && (
            <Banner tone="info" icon={IconCircleCheck}>
              Your account has been deleted
            </Banner>
          )}
          <h1 id="landing-title" className={styles.title}>
            Find something to do tonight with other solo travellers.
          </h1>
          <p className={styles.lead}>
            Small plans by travellers and hostels. Everyone who joins or hosts
            is ID-checked.
          </p>
          <ButtonLink href={SIGN_IN_PATH}>Get started</ButtonLink>
          <p className={styles.note}>
            Sample plans in {SAMPLE_CITY}. Open one to see it as a card.
          </p>
        </div>
        <PlanField />
      </section>
      <section aria-labelledby="how-it-works" className={styles.how}>
        <div>
          <h2 id="how-it-works" className={styles.heading}>
            How it works
          </h2>
          <ol className={styles.steps}>
            {STEPS.map(([step, detail]) => (
              <li key={step}>
                <strong>{step}</strong>
                <span>{detail}</span>
              </li>
            ))}
          </ol>
        </div>
        <figure aria-labelledby="sample-activity" className={styles.sample}>
          <PosterCard plan={SAMPLE_PLANS[0]} city={SAMPLE_CITY} />
          <figcaption id="sample-activity" className={styles.caption}>
            Example
          </figcaption>
        </figure>
      </section>
      <footer className={styles.footer}>
        <p>For solo travellers aged 18 and over.</p>
        <div className={styles.links}>
          <LegalLinks />
        </div>
      </footer>
    </MotionScope>
  );
}
