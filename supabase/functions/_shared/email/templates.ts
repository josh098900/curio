// What each of Curio's emails says. An email says what happened and links to the page that shows
// the rest: the email service keeps what it sends, so none holds a meeting point, a meeting note
// or a moderation reason. A host writes the title, so it's always in quotes and never starts a
// subject, where it could pass for Curio's own words.
import { layout } from "./layout.ts";
import type { EmailContent } from "./provider.ts";
import { type Times, whenOf } from "./when.ts";

export type Activity = Times & { title: string };

// Each template takes the address of the page its button opens.

const WHERE_AND_LEAVING =
  "Its page shows where to meet. If you can't make it, leave the activity there, so someone else can have your place.";

export const JoinConfirmed = (activity: Activity, link: string): EmailContent =>
  layout({
    subject: `You're going to “${activity.title}”`,
    paragraphs: [
      `You're going to “${activity.title}”.`,
      `When: ${whenOf(activity)}`,
      WHERE_AND_LEAVING,
    ],
    button: { label: "See where to meet", link },
  });

export const ActivityChanged = (
  activity: Activity,
  link: string,
): EmailContent =>
  layout({
    subject: `Changed: “${activity.title}”`,
    paragraphs: [
      `The time or the meeting point of “${activity.title}” has changed.`,
      `When: ${whenOf(activity)}`,
      WHERE_AND_LEAVING,
    ],
    button: { label: "See the activity", link },
  });

export const ActivityCancelled = (
  activity: Activity,
  link: string,
): EmailContent =>
  layout({
    subject: `Cancelled: “${activity.title}”`,
    paragraphs: [
      `“${activity.title}” is cancelled.`,
      `It was planned for ${whenOf(activity)}.`,
      "You don't need to do anything.",
    ],
    button: { label: "See the activity", link },
  });

export const Reminder = (activity: Activity, link: string): EmailContent =>
  layout({
    subject: `Starting soon: “${activity.title}”`,
    paragraphs: [
      `“${activity.title}” starts soon.`,
      `When: ${whenOf(activity)}`,
      WHERE_AND_LEAVING,
    ],
    button: { label: "See where to meet", link },
  });

/**
 * The same whether the host removed them or a block did. It opens Discover, because the activity's
 * own page is hidden from someone its host has blocked, which would tell them so. It gives no time:
 * times are read as an email is sent, and a host may have moved the activity to avoid them.
 */
export const ParticipantRemoved = (
  activity: Activity,
  site: string,
): EmailContent =>
  layout({
    subject: `You're no longer going to “${activity.title}”`,
    paragraphs: [
      `You're no longer going to “${activity.title}”.`,
      "You don't have a place any more, so please don't go along. There are other activities to join on Curio.",
    ],
    button: { label: "Find another activity", link: site },
  });

const DECISIONS = {
  approve_hostel: "Your hostel application has been approved",
  reject_hostel: "Your hostel application has been turned down",
  remove_message: "A message you sent has been removed",
  remove_activity: "An activity you were hosting has been removed",
  suspend_user: "Your account has been suspended",
  revoke_verification: "Your ID verification has been revoked",
  uphold_appeal: "We've looked at your appeal, and the decision stands",
  overturn_appeal: "We've looked at your appeal and reversed the decision",
};

/** `action` is the audit log's, for the actions that affect someone. */
export const ModerationDecision = (
  action: keyof typeof DECISIONS,
  link: string,
): EmailContent =>
  layout({
    subject: DECISIONS[action],
    paragraphs: [
      `${DECISIONS[action]}.`,
      "You can read the decision in Curio, with any reason given and what you can do next.",
    ],
    button: { label: "Read the decision", link },
  });

const OUTCOMES = {
  actioned: "We've looked at it and taken action.",
  dismissed: "We've looked at it, and no action was needed.",
};

/** Never says what happened to anyone else. */
export const ReportResolved = (
  outcome: keyof typeof OUTCOMES,
  link: string,
): EmailContent =>
  layout({
    subject: "We've looked at your report",
    paragraphs: [`Thank you for your report. ${OUTCOMES[outcome]}`],
    button: { label: "Open Curio", link },
  });

const ALERTS = {
  report_created: {
    subject: "A new report to review",
    text: "Someone has made a report on Curio.",
    label: "Review the report",
  },
  appeal_created: {
    subject: "A new appeal to review",
    text: "Someone has appealed against a decision on Curio.",
    label: "Review the appeal",
  },
  hostel_applied: {
    subject: "A new hostel application to review",
    text: "A hostel has applied to join Curio.",
    label: "Review the application",
  },
};

/** For the admin. It names nobody and repeats nothing anyone wrote. */
export const AdminAlert = (
  event: keyof typeof ALERTS,
  link: string,
): EmailContent => {
  const { subject, text, label } = ALERTS[event];
  return layout({ subject, paragraphs: [text], button: { label, link } });
};
