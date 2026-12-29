import { TERMS_VERSION } from "@curio/contracts";
import { IconArrowLeft } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link } from "@/shared/ui/Link";
import styles from "./LegalPage.module.css";

/** When the published version of the terms and privacy notice was last changed. */
const LAST_UPDATED = "29 December 2026";

export type LegalSection = {
  /** The heading's id, which the contents link to. */
  id: string;
  title: string;
  body: ReactNode;
};

/**
 * S05 and S06: a long reading page, with a way back, the version people accept at onboarding,
 * an introduction, contents linking to each numbered section, then the sections.
 */
export function LegalPage({
  title,
  intro,
  sections,
}: {
  title: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <article className={styles.page}>
      <div className={styles.top}>
        <Link href="/" className={styles.back}>
          <IconArrowLeft aria-hidden="true" />
          <span className="visually-hidden">Back to Curio</span>
        </Link>
        <h1 className={styles.title}>{title}</h1>
      </div>
      <p className={styles.version}>
        Version {TERMS_VERSION} · last updated {LAST_UPDATED}
      </p>
      <div className={styles.text}>{intro}</div>
      <nav aria-labelledby="contents" className={styles.contents}>
        <h2 id="contents" className={styles.heading}>
          Contents
        </h2>
        <ol>
          {sections.map(({ id, title }, i) => (
            <li key={id}>
              <Link href={`#${id}`}>
                {i + 1}. {title}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      {sections.map(({ id, title, body }, i) => (
        <section key={id} aria-labelledby={id} className={styles.text}>
          <h2 id={id} className={styles.heading}>
            {i + 1}. {title}
          </h2>
          {body}
        </section>
      ))}
    </article>
  );
}
