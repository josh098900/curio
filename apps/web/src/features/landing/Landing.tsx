import { IconCircleCheck } from "@tabler/icons-react";
import { SIGN_IN_PATH } from "@/shared/navigation";
import { Banner } from "@/shared/ui/Banner";
import { LegalLinks } from "@/shared/ui/LegalLinks";
import { Link } from "@/shared/ui/Link";
import { CampfireScene } from "./CampfireScene";
import { campFonts } from "./fonts";
import { MotionScope, PauseButton } from "./motion";
import { Sprite } from "./pixel/Sprite";
import { PlanBoard } from "./PlanBoard";
import { PosterCard } from "./PosterCard";
import { SAMPLE_CITY, SAMPLE_PLANS } from "./samples";
import { TearOffTabs } from "./TearOffTabs";
import styles from "./Landing.module.css";

const STEPS = [
  {
    step: "Verify your ID once.",
    detail:
      "A photo ID and a selfie, checked by Stripe. It takes about two minutes.",
  },
  {
    step: "See what's on near you.",
    detail: "Walks, food, day trips and quiz nights, soonest first.",
  },
  {
    step: "Tap Join and go.",
    detail: "The meeting point and group chat appear once you've joined.",
  },
];

// Each answer says only what Curio does. `pin` is the colour of the pin that holds its note up, red
// unless it says otherwise.
const QUESTIONS: { question: string; answer: string; pin?: string }[] = [
  {
    question: "Is Curio only for solo travellers?",
    answer:
      "It's made for people travelling on their own, aged 18 and over, so the people you meet are usually travelling alone too.",
  },
  {
    question: "What kind of plans can I find?",
    answer:
      "Small plans near you, tonight or soon: going out, food, day trips, the outdoors and chilled evenings, hosted by other travellers and by hostels.",
    pin: "#3d6fd0",
  },
  {
    question: "How much does it cost?",
    answer:
      "Nothing. Curio is free, and it never takes payment. Anything a plan costs, like your own meal, you pay for yourself.",
    pin: "#2f9a6a",
  },
  {
    question: "How do I know who I'm meeting?",
    answer:
      "Everyone who joins or hosts has been through an ID check. While Curio is a student project, Stripe runs its checks in test mode, so no real check takes place. Before you join you see the host, how many are going and their age bands. The meeting point and the group chat open once you've joined.",
    pin: "#a47bff",
  },
  {
    question: "Can I host my own plan?",
    answer:
      "Yes, once your ID is checked. Pick a time, a place and how many can come, and travellers nearby will see it.",
    pin: "#ff8a3d",
  },
  {
    question: "Do I need to download an app?",
    answer: "No. Curio runs in your browser, on your phone or a computer.",
    pin: "#ff7eb6",
  },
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
      <Header />
      <Hero deleted={deleted} />
      <HowItWorks />
      <Questions />
      <Footer />
    </MotionScope>
  );
}

function Header() {
  return (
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
  );
}

function Hero({ deleted }: { deleted: boolean }) {
  return (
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
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works" className={styles.how}>
      <div>
        <h2 id="how-it-works" className={styles.heading}>
          How it works
        </h2>
        <ol className={styles.steps}>
          {STEPS.map(({ step, detail }) => (
            <li key={step}>
              <strong>{step}</strong>
              <span>{detail}</span>
            </li>
          ))}
        </ol>
      </div>
      <figure aria-labelledby="sample-activity" className={styles.sample}>
        <Sprite name="pin" scale={3} swap="r:#5cffb0" className={styles.pin} />
        <PosterCard plan={SAMPLE_PLANS[0]} city={SAMPLE_CITY} />
        <figcaption id="sample-activity" className={styles.caption}>
          Example
        </figcaption>
      </figure>
    </section>
  );
}

/** The questions, as notes on a hostel's noticeboard. */
function Questions() {
  return (
    <section id="faq" aria-labelledby="faq-title" className={styles.faq}>
      <div className={styles.faqTop}>
        <div>
          <p className={styles.kicker}>Notes from the hostel board</p>
          <h2 id="faq-title" className={styles.faqTitle}>
            Questions people ask
          </h2>
        </div>
        <GlacierPoster />
      </div>
      <ul className={styles.notes}>
        {QUESTIONS.map(({ question, answer, pin }) => (
          <li key={question} className={styles.note}>
            <Sprite
              name="pin"
              scale={2}
              swap={pin && `r:${pin}`}
              className={styles.notePin}
            />
            <h3 className={styles.question}>{question}</h3>
            <p>{answer}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A lift share pinned to the noticeboard, with tabs to tear off. */
function GlacierPoster() {
  return (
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
            Leaving from the harbour. Pull a tab down to tear it off, or find
            the ride on Curio.
          </p>
        </div>
      </div>
      <div className={styles.perforation} />
      <TearOffTabs />
    </div>
  );
}

function Footer() {
  return (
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
  );
}
