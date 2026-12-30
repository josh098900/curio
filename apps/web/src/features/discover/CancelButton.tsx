import {
  ACTIVITY_MESSAGES,
  CANCEL_REASON,
  checkCancelReason,
  FIELD_RULE_MESSAGES,
} from "@curio/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { answerOf } from "@/shared/answer";
import { rememberChange } from "@/shared/changes";
import { useOnline } from "@/shared/shell/online";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Optional, TextArea } from "@/shared/ui/fields";
import { useToast } from "@/shared/ui/Toast";
import { cancelActivity } from "./actions";
import { SmallDialog } from "./SmallDialog";
import styles from "./SmallDialog.module.css";

const whoIsTold = (going: number) =>
  going === 0
    ? "Nobody is going yet."
    : `The ${going} ${going === 1 ? "person" : "people"} going will be told.`;

/** Cancels an activity for good, once its host has said they're sure (S27, FR-ACT-09). On its page. */
export function CancelButton({
  id,
  title,
  going,
}: {
  id: string;
  title: string;
  /** How many people are. */
  going: number;
}) {
  const router = useRouter();
  const showToast = useToast();
  const online = useOnline();
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [cancelling, startCancelling] = useTransition();
  const verdict = checkCancelReason(reason);
  const reasonError =
    "rule" in verdict ? FIELD_RULE_MESSAGES[verdict.rule] : undefined;

  function cancel() {
    setFailure(null);
    startCancelling(async () => {
      const answer = await answerOf(cancelActivity({ id, reason }));
      if (!answer.ok) return setFailure(answer.message);
      // The dialog goes first: nothing under it can take the focus or be read out.
      flushSync(() => setAsking(false));
      button.current?.closest("article")?.focus({ preventScroll: true });
      rememberChange();
      router.refresh();
      showToast({ message: ACTIVITY_MESSAGES.cancelled });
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
        Cancel activity
      </Button>
      {asking && (
        <SmallDialog
          label="Cancelling"
          closeLabel="Keep it"
          onClose={() => setAsking(false)}
        >
          <div className={styles.question}>
            <h2>
              Cancel <bdi>{title}</bdi>?
            </h2>
            <p>{whoIsTold(going)} This can&apos;t be undone.</p>
            {failure && <Banner tone="error">{failure}</Banner>}
            <TextArea
              label={
                <>
                  Reason
                  <Optional />
                </>
              }
              hint={`Shown to the people going. Up to ${CANCEL_REASON.max} characters`}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={reasonError}
            />
            <Button
              variant="destructive"
              wide
              disabled={cancelling || Boolean(reasonError)}
              onClick={cancel}
            >
              {cancelling ? "Cancelling…" : "Cancel activity"}
            </Button>
          </div>
        </SmallDialog>
      )}
    </>
  );
}
