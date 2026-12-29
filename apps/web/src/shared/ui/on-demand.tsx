import { IconRefresh } from "@tabler/icons-react";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { reportBrowserError } from "../browser-errors";
import { Banner } from "./Banner";
import { Button } from "./Button";
import styles from "./on-demand.module.css";

/**
 * A module's default component, whose code is fetched the first time it's shown. If that fails, as
 * when the connection drops, it says so and can be tried again. next/dynamic would take the whole
 * page to its error page instead, with whatever was typed in it.
 */
export function onDemand<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  { opening, failure }: { opening?: string; failure: string },
) {
  return function OnDemand(props: Props) {
    const [Loaded, setLoaded] = useState<ComponentType<Props> | null>(null);
    const [failed, setFailed] = useState(false);
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (failed) return;
      load()
        .then((module) => setLoaded(() => module.default))
        .catch((error) => {
          reportBrowserError(error);
          setFailed(true);
        });
    }, [failed]);

    function tryAgain() {
      setFailed(false);
      // The button pressed goes, so the focus moves to where the component will be.
      box.current?.focus();
    }

    return (
      <div ref={box} tabIndex={-1}>
        {Loaded && <Loaded {...props} />}
        {!Loaded && !failed && opening && <p role="status">{opening}</p>}
        {failed && (
          <div className={styles.failure}>
            <Banner tone="error" title={failure}>
              Check your connection, then try again.
            </Banner>
            <Button
              variant="secondary"
              icon={<IconRefresh aria-hidden="true" />}
              onClick={tryAgain}
            >
              Try again
            </Button>
          </div>
        )}
      </div>
    );
  };
}
