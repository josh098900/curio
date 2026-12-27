// Which state S18 shows, without the page round it: the rules that decide when Checking ends
// (WEB-UI-19) and whether to go on listening.
import { describe, expect, it } from "vitest";
import type { MyVerification } from "@/server/verification";
import {
  mayGetResult,
  NO_ATTEMPT,
  viewOf,
  type Attempt,
} from "./verificationView";

const unverified: MyVerification = {
  status: "unverified",
  checking: false,
  reason: null,
  triesLeft: 3,
  nextTryInHours: null,
};
const expired: MyVerification = {
  ...unverified,
  status: "requires_input",
  reason: "document_expired",
  triesLeft: 1,
};
const submitted = (startedFrom: MyVerification, noticed = false): Attempt => ({
  step: "submitted",
  startedFrom,
  noticed,
});

describe("WEB-UI-19 when a submitted check has its result", () => {
  it.each<[string, Attempt, MyVerification, string]>([
    ["nothing new", submitted(expired), expired, "checking"],
    [
      "the last try now counts as used",
      submitted(expired),
      { ...expired, triesLeft: 0 },
      "checking",
    ],
    [
      "a check that has only started, though noticed",
      submitted(expired, true),
      { ...expired, status: "pending", reason: null },
      "checking",
    ],
    ["the same reason, noticed", submitted(expired, true), expired, "retry"],
    [
      "another reason, with no notice",
      submitted(expired),
      { ...expired, reason: "selfie_face_mismatch" },
      "retry",
    ],
    [
      "verified, with no notice",
      submitted(expired),
      { ...expired, status: "verified", reason: null },
      "verified",
    ],
  ])("WEB-UI-19 %s", (_, attempt, verification, view) => {
    expect(viewOf(attempt, verification, false)).toBe(view);
  });
});

describe("WEB-UI-19 whether a result could still arrive", () => {
  it.each<[string, Attempt["step"], MyVerification, boolean]>([
    ["before Start", "none", unverified, false],
    ["while Stripe's window is open", "open", unverified, true],
    ["on the last try", "open", { ...expired, triesLeft: 0 }, true],
    ["after it closed without submitting", "closed", unverified, true],
    [
      "once a refusal has arrived",
      "closed",
      { ...unverified, status: "refused" },
      false,
    ],
    ["after a start that failed", "failed", unverified, false],
  ])("WEB-UI-19 %s", (_, step, verification, expected) => {
    const attempt = { ...NO_ATTEMPT, step, startedFrom: verification };
    const view = viewOf(attempt, verification, false);
    expect(mayGetResult(attempt, view)).toBe(expected);
  });
});
