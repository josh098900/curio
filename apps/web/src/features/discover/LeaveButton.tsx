import { ACTIVITY_MESSAGES } from "@curio/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { answerOf } from "@/shared/answer";
import { rememberChange } from "@/shared/changes";
import { useOnline } from "@/shared/shell/online";
import { Button } from "@/shared/ui/Button";
import { useToast } from "@/shared/ui/Toast";
import { leaveActivity } from "./actions";
import { SmallDialog } from "./SmallDialog";
import styles from "./SmallDialog.module.css";

/** Gives up someone's place, once they've said they're sure (S22, FR-ACT-07). On the activity's page. */
export function LeaveButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const showToast = useToast();
  const online = useOnline();
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [leaving, startLeaving] = useTransition();

  function leave() {
    startLeaving(async () => {
      const answer = await answerOf(leaveActivity({ id }));
      // The dialog goes first: nothing under it can take the focus or be read out.
      flushSync(() => setAsking(false));
      if (answer.ok) {
        button.current?.closest("article")?.focus({ preventScroll: true });
        rememberChange();
        router.refresh();
      } else button.current?.focus();
      showToast({
        message: answer.ok ? ACTIVITY_MESSAGES.left : answer.message,
      });
    });
  }

  return (
    <>
      <Button
        ref={button}
        variant="destructive"
        disabled={!online}
        onClick={() => setAsking(true)}
      >
        Leave this activity
      </Button>
      {asking && (
        <SmallDialog
          label="Leaving"
          closeLabel="Stay"
          onClose={() => setAsking(false)}
        >
          <div className={styles.question}>
            <h2>
              Leave <bdi>{title}</bdi>?
            </h2>
            <p>Your space opens up for someone else.</p>
            <Button
              variant="destructive"
              wide
              disabled={leaving}
              onClick={leave}
            >
              {leaving ? "Leaving…" : "Leave"}
            </Button>
          </div>
        </SmallDialog>
      )}
    </>
  );
}
