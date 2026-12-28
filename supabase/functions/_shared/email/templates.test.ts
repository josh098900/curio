import assert from "node:assert/strict";
import {
  ActivityCancelled,
  ActivityChanged,
  AdminAlert,
  JoinConfirmed,
  ModerationDecision,
  ParticipantRemoved,
  Reminder,
  ReportResolved,
} from "./templates.ts";

const SITE = "https://curio.example";
const PAGE = `${SITE}/the-page?from=email&tab=1`;

const quiz = {
  title: "Quiz night",
  startsAt: new Date("2027-01-10T19:30:00Z"),
  endsAt: new Date("2027-01-10T21:00:00Z"),
  timezone: "Europe/Lisbon",
};

const aboutAnActivity = (activity: typeof quiz) => [
  JoinConfirmed(activity, PAGE),
  ActivityChanged(activity, PAGE),
  ActivityCancelled(activity, PAGE),
  Reminder(activity, PAGE),
  ParticipantRemoved(activity, SITE),
];

const everyEmail = [
  ...aboutAnActivity(quiz),
  ModerationDecision("suspend_user", PAGE),
  ReportResolved("actioned", PAGE),
  AdminAlert("report_created", PAGE),
];

Deno.test("UT-MAIL-06 a join confirmation, as its plain text reads", () => {
  const { subject, text } = JoinConfirmed(quiz, PAGE);
  assert.equal(subject, "You're going to “Quiz night”");
  assert.equal(
    text,
    `Curio

You're going to “Quiz night”.

When: Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time

Its page shows where to meet. If you can't make it, leave the activity there, so someone else can have your place.

See where to meet:
${PAGE}
`,
  );
});

Deno.test("UT-MAIL-06 the HTML says the same, with one link", () => {
  const { html } = JoinConfirmed(quiz, PAGE);
  for (
    const part of [
      "<p>You&#39;re going to “Quiz night”.</p>",
      "<p>When: Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time</p>",
      `<a href="${SITE}/the-page?from=email&amp;tab=1"`,
      ">See where to meet</a>",
    ]
  ) assert.ok(html.includes(part), part);
});

Deno.test("UT-MAIL-06 every email about an activity says when it is, except a removal", () => {
  for (
    const email of [JoinConfirmed, ActivityChanged, ActivityCancelled, Reminder]
  ) {
    const { subject, text } = email(quiz, PAGE);
    assert.ok(
      text.includes("Sun 10 Jan, 7:30 pm to 9:00 pm, Lisbon time"),
      subject,
    );
  }
});

Deno.test("UT-MAIL-06 every email loads nothing: no images, fonts, styles or tracking", () => {
  for (const { subject, html } of everyEmail) {
    assert.doesNotMatch(html, /<(img|link|style|script|iframe)|url\(/, subject);
    assert.equal(
      html.match(/https?:/g)?.length,
      1,
      `${subject}: only its link`,
    );
  }
});

Deno.test("UT-VAL-13 HTML in a title arrives escaped", () => {
  const title =
    `<script>alert(1)</script><a href="https://evil.example">Win & 'go'</a>`;
  for (const { subject, html, text } of aboutAnActivity({ ...quiz, title })) {
    assert.ok(
      html.includes(
        "“&lt;script&gt;alert(1)&lt;/script&gt;&lt;a href=&quot;https://evil.example&quot;&gt;Win &amp; &#39;go&#39;&lt;/a&gt;”",
      ),
      subject,
    );
    assert.equal(html.match(/<(a|script)\b/g)?.length, 1, subject);
    // The subject and the plain text aren't HTML, so they show the title as it was typed.
    assert.ok(subject.includes(title));
    assert.ok(text.includes(title), subject);
  }
});

Deno.test("UT-VAL-13 a title can't pass for Curio's own words: it's in quotes, after them", () => {
  const title = "Your ID check has expired";
  for (const { subject, text } of aboutAnActivity({ ...quiz, title })) {
    assert.match(subject, /^[A-Z][^“]+“Your ID check has expired”$/);
    assert.doesNotMatch(text, /(?<!“)Your ID check has expired/, subject);
  }
});

Deno.test("UT-MAIL-07 someone removed isn't told who did it, why or its time now, or sent to its page", () => {
  const { subject, html, text } = ParticipantRemoved(quiz, SITE);
  assert.equal(subject, "You're no longer going to “Quiz night”");
  assert.doesNotMatch(text, /host|hostel|remove|block|report|admin|reason/i);
  assert.doesNotMatch(text, /Jan|\d (am|pm)/);
  assert.ok(html.includes(`href="${SITE}"`));
});

Deno.test("UT-MAIL-05 a report's outcome says only that action was taken, or none was needed", () => {
  const says = (outcome: string) =>
    `Curio

Thank you for your report. We've looked at it${outcome}

Open Curio:
${PAGE}
`;
  const actioned = ReportResolved("actioned", PAGE);
  const dismissed = ReportResolved("dismissed", PAGE);
  assert.equal(actioned.text, says(" and taken action."));
  assert.equal(dismissed.text, says(", and no action was needed."));
  for (const { subject } of [actioned, dismissed]) {
    assert.equal(subject, "We've looked at your report");
  }
});

Deno.test("UT-MAIL-08 a decision's email says what was decided, and that the reason is in Curio", () => {
  const { subject, text } = ModerationDecision("suspend_user", PAGE);
  assert.equal(subject, "Your account has been suspended");
  assert.ok(text.includes("Your account has been suspended."));
  assert.ok(text.includes("You can read the decision in Curio"));
});

Deno.test("UT-MAIL-08 an admin's alert says what's waiting, and nothing about whom", () => {
  const { subject, text } = AdminAlert("report_created", PAGE);
  assert.equal(subject, "A new report to review");
  assert.ok(text.includes("Someone has made a report on Curio."));
  assert.ok(text.endsWith(`Review the report:\n${PAGE}\n`));
});
