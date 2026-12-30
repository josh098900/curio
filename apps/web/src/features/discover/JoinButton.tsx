import {
  ACTIVITY_MESSAGES,
  ERROR_MESSAGES,
  type ErrorCode,
} from "@curio/contracts";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { answerOf } from "@/shared/answer";
import { rememberChange } from "@/shared/changes";
import { useOnline } from "@/shared/shell/online";
import { statusAt } from "@/shared/status";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { onDemand } from "@/shared/ui/on-demand";
import { useToast } from "@/shared/ui/Toast";
import type { Standing } from "@/shared/ui/VerifyFirst";
import { joinActivity, leaveActivity } from "./actions";
import type { AttendanceChange, ShownActivity } from "./facts";

const VerifyToJoin = onDemand(() => import("./VerifyToJoin"), {
  failure: "This couldn't open.",
});

const VERIFY_LABELS = {
  unverified: "Verify to join",
  checking: "Checking your ID",
  refused: "Why can't I join?",
};

/** What a refusal says has changed about the activity since it was read, if anything. */
function newsIn(code: ErrorCode, startsAt: string): AttendanceChange | null {
  if (code === "FULL") return { status: "full", spaces_left: 0 };
  if (code !== "CLOSED") return null;
  // Before the start, only cancelling an activity closes it.
  const started = Date.parse(startsAt) <= Date.now();
  return { status: started ? "in_progress" : "cancelled" };
}

/**
 * The next step into an activity, for whoever is looking: join it in one press (FR-ACT-05), verify
 * first (FR-VER-05), or go to its page once they're going or if it's theirs. It sits in the
 * activity's article, which takes the focus when the button goes. Nothing is sent while offline,
 * nor kept to send later.
 */
export function JoinButton({
  activity,
  viewerId,
  standing,
  now,
  onChange,
}: {
  activity: ShownActivity;
  viewerId: string;
  standing: Standing;
  now: number;
  /** Told what changed, unless it's on the activity's own page, which is read again. */
  onChange?: (change: AttendanceChange) => void;
}) {
  const router = useRouter();
  const showToast = useToast();
  const online = useOnline();
  const button = useRef<HTMLButtonElement>(null);
  const [joining, startJoining] = useTransition();
  const [explaining, setExplaining] = useState(false);
  const { id, status, joined_count, spaces_left, has_joined } = activity;
  const page = `/activities/${id}`;

  function tell(change: AttendanceChange) {
    rememberChange();
    onChange?.(change);
    // Someone can be there by now, having joined from Discover.
    if (window.location.pathname === page) router.refresh();
  }

  function join() {
    startJoining(async () => {
      const answer = await answerOf(joinActivity({ id }));
      if (answer.ok) {
        button.current?.closest("article")?.focus({ preventScroll: true });
        tell({
          status: spaces_left === 1 ? "full" : status,
          joined_count: joined_count + 1,
          spaces_left: spaces_left - 1,
          has_joined: true,
        });
        showToast({
          message: ACTIVITY_MESSAGES.joined,
          action: { label: "Undo", onClick: undo },
        });
        return;
      }
      // Revoked since the page was read, which shows the way to verify in the button's place.
      if (answer.code === "NOT_VERIFIED") return router.refresh();
      const news = newsIn(answer.code, activity.starts_at);
      if (news) tell(news);
      showToast({ message: answer.message });
    });
  }

  async function undo() {
    const answer = await answerOf(leaveActivity({ id }));
    if (answer.ok) tell({ status, joined_count, spaces_left, has_joined });
    showToast({
      message: answer.ok ? ACTIVITY_MESSAGES.left : answer.message,
    });
  }

  if (activity.host_id === viewerId)
    return (
      <ButtonLink href={page} variant="secondary" wide>
        Manage
      </ButtonLink>
    );
  if (has_joined)
    return (
      <ButtonLink href={page} variant="secondary" wide>
        See the meeting point
      </ButtonLink>
    );
  const statusNow = statusAt(activity, now);
  if (statusNow !== "scheduled")
    return (
      <Button variant="secondary" wide disabled>
        {statusNow === "full" ? ERROR_MESSAGES.FULL : "Joining has closed"}
      </Button>
    );
  if (standing !== "verified")
    return (
      <>
        <Button wide onClick={() => setExplaining(true)}>
          {VERIFY_LABELS[standing]}
        </Button>
        {explaining && (
          <VerifyToJoin
            standing={standing}
            next={page}
            onClose={() => setExplaining(false)}
          />
        )}
      </>
    );
  return (
    <Button ref={button} wide disabled={joining || !online} onClick={join}>
      {joining ? "Joining…" : "Join"}
    </Button>
  );
}
