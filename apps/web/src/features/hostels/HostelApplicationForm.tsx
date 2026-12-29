"use client";

import {
  checkHostel,
  ERROR_MESSAGES,
  HOSTEL_ALREADY_PENDING,
  type HostelDetails,
  type HostelField,
  type Point,
} from "@curio/contracts";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { answerOf } from "@/shared/answer";
import type { Named } from "@/shared/names";
import { PinField } from "@/shared/places/PinField";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { Optional, Select, TextField } from "@/shared/ui/fields";
import styles from "@/shared/ui/Form.module.css";
import { Link } from "@/shared/ui/Link";
import { applyHostel } from "./actions";

const PinPicker = dynamic(
  () => import("@/shared/places/PinPicker").then((module) => module.PinPicker),
  { ssr: false, loading: () => <p role="status">Opening the map…</p> },
);

/** The first control to fix. The location is a group, so its button takes the focus. */
const FIRST_WRONG = "[aria-invalid], [data-invalid] button";

type TextFieldName = Exclude<HostelField, "location">;
/** What someone has filled in so far, named as apply_hostel names it. */
type Draft = Record<TextFieldName, string> & { location: Point | null };
/** What to say beside each field to put right. */
type Errors = Partial<Record<HostelField, string>>;

const hasAny = (errors: Errors) => Object.keys(errors).length > 0;

/** An empty form, or the details of an application that was rejected, to put right. */
const draftFrom = (rejected: HostelDetails | null): Draft => ({
  name: rejected?.name ?? "",
  address: rejected?.address ?? "",
  city: rejected?.city ?? "",
  country: rejected?.country ?? "",
  location: rejected?.location ?? null,
  timezone: rejected?.timezone ?? "",
  website: rejected?.website ?? "",
  contact_email: rejected?.contact_email ?? "",
  contact_phone: rejected?.contact_phone ?? "",
  applicant_role: rejected?.applicant_role ?? "",
});

function errorsIn(draft: Draft): Errors {
  const verdict = checkHostel(draft);
  return "value" in verdict ? {} : verdict.messages;
}

/** S40: an application to register a hostel, sent once everything in it is right (FR-HOS-01). */
export function HostelApplicationForm({
  countries,
  rejected,
}: {
  countries: Named[];
  /** The application this one replaces, to start from. */
  rejected: HostelDetails | null;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState(() => draftFrom(rejected));
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<ReactNode>(null);
  const [choosingLocation, setChoosingLocation] = useState(false);
  const [sending, startSending] = useTransition();

  function change(changes: Partial<Draft>) {
    const changed = { ...draft, ...changes };
    setDraft(changed);
    // A mark goes once its field is right. New marks wait until the form is sent.
    setErrors(
      Object.fromEntries(
        Object.entries(errorsIn(changed)).filter(([field]) => field in errors),
      ),
    );
  }

  /** Marks the fields to fix, and takes the focus to the first of them. */
  function markErrors(found: Errors) {
    // Rendered at once, so there's something to give the focus to.
    flushSync(() => setErrors(found));
    form.current?.querySelector<HTMLElement>(FIRST_WRONG)?.focus();
  }

  function send(event: FormEvent) {
    event.preventDefault();
    setFailure(null);
    const wrong = errorsIn(draft);
    if (hasAny(wrong)) return markErrors(wrong);
    setErrors({});

    startSending(async () => {
      const result = await answerOf(applyHostel(draft));
      if (result.ok) return router.push("/profile/hostel");
      if (result.code === "INVALID_INPUT") return markErrors(result.fields);
      // Revoked since the page was read, which shows the way to verify in the form's place.
      if (result.code === "NOT_VERIFIED") return router.refresh();
      setFailure(
        result.code === "NOT_ALLOWED" ? (
          <>
            {HOSTEL_ALREADY_PENDING}{" "}
            <Link href="/profile/hostel">See your application</Link>
          </>
        ) : (
          result.message
        ),
      );
    });
  }

  /** What ties a text field to its part of the draft. */
  const text = (field: TextFieldName) => ({
    value: draft[field],
    onChange: ({ target }: { target: { value: string } }) =>
      change({ [field]: target.value }),
    error: errors[field],
  });

  return (
    <>
      <form ref={form} onSubmit={send} noValidate className={styles.form}>
        <div>
          <h1 className={styles.title}>Register a hostel</h1>
          <p>
            Post your hostel&apos;s events on Curio. An admin checks every
            application before the hostel appears.
          </p>
        </div>
        {hasAny(errors) && (
          <Banner tone="error">{ERROR_MESSAGES.INVALID_INPUT}</Banner>
        )}
        {failure && <Banner tone="error">{failure}</Banner>}

        <section className={styles.group}>
          <h2>The hostel</h2>
          <TextField
            label="Hostel name"
            autoComplete="organization"
            {...text("name")}
          />
          <TextField
            label="Address"
            hint="The street and number"
            autoComplete="address-line1"
            {...text("address")}
          />
          <TextField
            label="City"
            autoComplete="address-level2"
            {...text("city")}
          />
          <Select label="Country" autoComplete="country" {...text("country")}>
            <option value="">Choose a country</option>
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
          <PinField
            label="Location"
            hint="Everyone sees this once the hostel is approved."
            isSet={draft.location !== null}
            onOpen={() => setChoosingLocation(true)}
            error={errors.location ?? errors.timezone}
          />
          <TextField
            label={
              <>
                Website
                <Optional />
              </>
            }
            hint="Starting with https://"
            type="url"
            autoComplete="url"
            {...text("website")}
          />
        </section>

        <section className={styles.group}>
          <div>
            <h2>Contact details</h2>
            <p>The admin uses these to check the application.</p>
          </div>
          <TextField
            label="Contact email"
            type="email"
            autoComplete="email"
            {...text("contact_email")}
          />
          <TextField
            label={
              <>
                Contact phone
                <Optional />
              </>
            }
            hint="Include the country code, like +351"
            type="tel"
            autoComplete="tel"
            {...text("contact_phone")}
          />
        </section>

        <section className={styles.group}>
          <h2>You</h2>
          <TextField
            label="Your role at the hostel"
            hint="For example, owner, manager or events coordinator"
            autoComplete="organization-title"
            {...text("applicant_role")}
          />
        </section>

        <Button type="submit" wide disabled={sending}>
          {sending ? "Submitting…" : "Submit application"}
        </Button>
      </form>
      {/* Beside the form, not in it: the picker's search is a form of its own. */}
      {choosingLocation && (
        <PinPicker
          title="Location"
          marks="the hostel"
          seenBy="everyone sees it once the hostel is approved"
          current={draft.location}
          onUse={({ point, timeZone }) =>
            change({ location: point, timezone: timeZone })
          }
          onClose={() => setChoosingLocation(false)}
        />
      )}
    </>
  );
}
