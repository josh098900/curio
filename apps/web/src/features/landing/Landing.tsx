import { IconCircleCheck } from "@tabler/icons-react";
import { SIGN_IN_PATH } from "@/shared/navigation";
import { Banner } from "@/shared/ui/Banner";
import { LegalLinks } from "@/shared/ui/LegalLinks";
import { Link } from "@/shared/ui/Link";
import { CampfireScene, PlanBoard, TearOffTabs } from "./Campfire";
import { campFonts } from "./fonts";
import { MotionScope, PauseButton } from "./motion";
import { Sprite } from "./pixel/Sprite";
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

const PIN_COLOURS = [
  "",
  "r:#3d6fd0",
  "r:#2f9a6a",
  "r:#a47bff",
  "r:#ff8a3d",
  "r:#ff7eb6",
];

// Each answer says only what Curio does.
const QUESTIONS = [
  [
    "Is Curio only for solo travellers?",
    "It's made for people travelling on their own, aged 18 and over, so the people you meet are usually travelling alone too.",
  ],
  [
    "What kind of plans can I find?",
    "Small plans near you, tonight or soon: going out, food, day trips, the outdoors and chilled evenings, hosted by other travellers and by hostels.",
  ],
  [
    "How much does it cost?",
    "Nothing. Curio is free, and it never takes payment. Anything a plan costs, like your own meal, you pay for yourself.",
  ],
  [
    "How do I know who I'm meeting?",
    "Everyone who joins or hosts has been through an ID check. While Curio is a student project, Stripe runs its checks in test mode, so no real check takes place. Before you join you see the host, how many are going and their age bands. The meeting point and the group chat open once you've joined.",
  ],
  [
    "Can I host my own plan?",
    "Yes, once your ID is checked. Pick a time, a place and how many can come, and travellers nearby will see it.",
  ],
  [
    "Do I need to download an app?",
    "No. Curio runs in your browser, on your phone or a computer.",
  ],
];

/**
 * S01 Landing, for someone signed out: a campfire at night with sample plans beside it that open
 * as cards, how it works beside one example card, questions on a hostel noticeboard, and the way
 * in (FR-ACC-01). It's the night scene whatever the device's theme. With `deleted`, it first says
 * the account has been deleted; deleting an account sends the person to /?deleted=1 (T46). Its
 * links to the terms and privacy notice are at the foot (NFR-PRI-02).
 */
export function Landing({ deleted }: { deleted: boolean }) {
  return (
    <MotionScope className={`${styles.page} ${campFonts}`}>
      <header className={styles.header}>
        <Link href="/" className={styles.wordmark}>
          <Sprite name="campfire" scale={3} fps={6} />
          curio
        </Link>
        <nav aria-label="Landing page" className={styles.nav}>
          <a href="#faq" className={styles.navLink}>
            FAQ
          </a>
          <Link href={SIGN_IN_PATH} className={styles.signIn}>
            Sign in
          </Link>
        </nav>
      </header>

      <section aria-labelledby="landing-title" className={styles.hero}>
        <CampfireScene className={styles.scene} />
        <div className={styles.panel}>
          {deleted && (
            <Banner tone="info" icon={IconCircleCheck}>
              Your account has been deleted
            </Banner>
          )}
          <h1 id="landing-title" className={styles.title}>
            Travel solo, never on your <span className={styles.glow}>own.</span>
          </h1>
          <p className={styles.lead}>
            Curio finds small plans near you and how many solo travellers are
            already going. Everyone who joins or hosts is ID-checked. Pull up a
            log.
          </p>
          <Link href={SIGN_IN_PATH} className={styles.start}>
            Start exploring
            <Sprite name="campfire" scale={2} fps={6} />
          </Link>
        </div>
        <PlanBoard className={styles.boardWrap} />
        <PauseButton className={styles.pause} />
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
          <Sprite
            name="pin"
            scale={3}
            swap="r:#5cffb0"
            className={styles.pin}
          />
          <PosterCard plan={SAMPLE_PLANS[0]} city={SAMPLE_CITY} />
          <figcaption id="sample-activity" className={styles.caption}>
            Example
          </figcaption>
        </figure>
      </section>

      <section id="faq" aria-labelledby="faq-title" className={styles.faq}>
        <div className={styles.faqTop}>
          <div>
            <p className={styles.kicker}>Notes from the hostel board</p>
            <h2 id="faq-title" className={styles.faqTitle}>
              Questions people ask
            </h2>
          </div>
          <div className={styles.poster}>
            <Sprite
              name="pin"
              scale={2}
              swap="r:#5cffb0"
              className={styles.posterPin}
            />
            <div className={styles.posterBody}>
              <Sprite name="van" scale={3} />
              <div>
                <h3 className={styles.posterTitle}>Ride to the glacier</h3>
                <p className={styles.posterWhen}>Sat · 7am · 2 seats</p>
                <p className={styles.posterText}>
                  Leaving from the harbour. Pull a tab down to tear it off, or
                  find the ride on Curio.
                </p>
              </div>
            </div>
            <div className={styles.perforation} />
            <TearOffTabs />
          </div>
        </div>
        <ul className={styles.notes}>
          {QUESTIONS.map(([question, answer], i) => (
            <li key={question} className={styles.note}>
              <Sprite
                name="pin"
                scale={2}
                swap={PIN_COLOURS[i]}
                className={styles.notePin}
              />
              <h3 className={styles.question}>{question}</h3>
              <p>{answer}</p>
            </li>
          ))}
        </ul>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerTop}>
          <div>
            <p className={styles.footerMark}>curio</p>
            <p className={styles.footerLine}>
              Plans for solo travellers aged 18 and over.
            </p>
          </div>
          <div className={styles.campers} aria-hidden="true">
            <Sprite name="tent" scale={4} />
            <Sprite
              name="face"
              scale={3}
              fps={0.6}
              swap="H:#2b2140,F:#b07a4f,T:#ffd23f"
            />
            <Sprite name="campfire" scale={4} fps={6} />
            <Sprite
              name="face"
              scale={3}
              fps={0.5}
              swap="H:#ffd23f,F:#ffd3a8,T:#5fd97a"
            />
          </div>
        </div>
        <div className={styles.links}>
          <LegalLinks />
        </div>
      </footer>
    </MotionScope>
  );
}
