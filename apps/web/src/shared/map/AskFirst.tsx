import { IconMap } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Button } from "../ui/Button";
import { Link } from "../ui/Link";
import styles from "./AskFirst.module.css";

/** Says what opening a map keeps in the browser, in the map's place until someone agrees. */
export function AskFirst({
  onAgree,
  instead,
}: {
  onAgree: () => void;
  instead: ReactNode;
}) {
  return (
    <div className={styles.notice}>
      <p>
        Curio&apos;s maps come from Mapbox, which sees the areas you view. It
        also keeps a random ID and copies of those areas in this browser, and
        uses the ID to measure how its maps are used.
      </p>
      <Button
        variant="secondary"
        icon={<IconMap aria-hidden="true" />}
        onClick={onAgree}
      >
        Agree and show the map
      </Button>
      {instead}
      <Link href="/privacy#cookies" target="_blank">
        Privacy notice (opens in a new tab)
      </Link>
    </div>
  );
}
