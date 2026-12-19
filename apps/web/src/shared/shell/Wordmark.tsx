import { Link } from "../ui/Link";
import { Fire } from "../ui/pixel";
import styles from "./Wordmark.module.css";

/** The logo: a pixel campfire and "curio" in Jersey 10, in the colour of the bar it sits on. */
export function Wordmark() {
  return (
    <Link href="/" className={styles.wordmark}>
      <Fire className={styles.fire} />
      curio
    </Link>
  );
}
