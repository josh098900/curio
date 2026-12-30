import {
  messagesOf,
  type ActivityField,
  type ActivityInput,
  type ActivityProblem,
} from "@curio/contracts";
import { useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import {
  toActivityInput,
  withChanges,
  type ActivityDraft,
  type ChangeDraft,
} from "./activityDraft";
import { useDeviceTimeZone } from "./timeZones";

/** The first control to fix. A group of controls can't take the focus, so its first control does. */
const FIRST_WRONG =
  "input[aria-invalid], textarea[aria-invalid], [aria-invalid] input, [data-invalid] button";

type FieldErrors = Partial<Record<ActivityField, string>>;

const hasAny = (errors: FieldErrors) => Object.keys(errors).length > 0;

/** An activity's form as someone fills it in, and what's wrong with it once they've tried to send it. */
export function useActivityForm({
  id,
  initial,
  check,
}: {
  /** The activity's. */
  id: string;
  /** What the form opens with. */
  initial: ActivityDraft;
  check: (
    input: ActivityInput,
  ) => { value: unknown } | { problems: ActivityProblem[] };
}) {
  const deviceTimeZone = useDeviceTimeZone();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);

  const inputFrom = (draft: ActivityDraft) =>
    toActivityInput(draft, { id, deviceTimeZone });

  function errorsIn(input: ActivityInput): FieldErrors {
    const verdict = check(input);
    return "problems" in verdict ? messagesOf(verdict.problems) : {};
  }

  const change: ChangeDraft = (changes) => {
    const changed = withChanges(draft, changes, deviceTimeZone);
    setDraft(changed);
    // A mark goes once its field is right, which another field can make it: the end by the start,
    // and both by the meeting point's time zone. New marks wait until the form is sent again.
    const wrong = errorsIn(inputFrom(changed));
    setErrors((marked) =>
      Object.fromEntries(
        Object.entries(wrong).filter(([field]) => field in marked),
      ),
    );
  };

  /** Marks the fields to fix, and takes the focus to the first of them. */
  function markErrors(found: FieldErrors) {
    // Rendered at once, so there's something to give the focus to.
    flushSync(() => setErrors(found));
    form.current?.querySelector<HTMLElement>(FIRST_WRONG)?.focus();
  }

  /** Sends the form, or marks what's wrong with it. */
  function submit(event: FormEvent, send: (input: ActivityInput) => void) {
    event.preventDefault();
    setFailure(null);
    const input = inputFrom(draft);
    const wrong = errorsIn(input);
    if (hasAny(wrong)) return markErrors(wrong);
    setErrors({});
    send(input);
  }

  function startAgain() {
    setDraft(initial);
    setErrors({});
    setFailure(null);
  }

  return {
    form,
    draft,
    errors,
    hasErrors: hasAny(errors),
    failure,
    deviceTimeZone,
    change,
    markErrors,
    setFailure,
    submit,
    startAgain,
  };
}
