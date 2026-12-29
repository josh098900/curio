"use client";

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import type { ActionFailure } from "@/server/action";
import { answerOf } from "@/shared/answer";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import { TextField } from "@/shared/ui/fields";
import { requestCode, signInWithCode } from "./actions";
import { Turnstile } from "./Turnstile";
import styles from "./EmailSignInForm.module.css";

/** How long Auth makes someone wait between codes for one address. */
const RESEND_AFTER_MS = 60_000;

/** Seconds until another code can be asked for, counting from when the last one was sent. */
function secondsUntilResend(sentAt: number, now: number): number {
  return Math.max(0, Math.ceil((sentAt + RESEND_AFTER_MS - now) / 1000));
}

/**
 * S02 and S03 on one page: the email address, then the code. The address the code went to stays in
 * this page's memory between the two, never in a URL, and S03 uses it for everything. Auth checks
 * the CAPTCHA and sends at most one code every 60 seconds (WEB-ACT-13); the form offers a code only
 * once Turnstile has given a token, and waits 60 seconds before offering another.
 */
export function EmailSignInForm({
  next,
  siteKey,
  nonce,
  notice,
  otherWays,
}: {
  next: string | null;
  siteKey: string;
  nonce?: string;
  /** A message for S02, such as a Google sign-in that didn't finish. */
  notice?: string;
  /** Google, and Apple if it's on, shown with S02 only. */
  otherWays: ReactNode;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ to: string; at: number } | null>(null);
  const [now, setNow] = useState(0);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [widget, setWidget] = useState(0);
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);

  const step = sent === null ? "email" : "code";
  const wait = sent === null ? 0 : secondsUntilResend(sent.at, now);

  useEffect(() => {
    if (step === "code") heading.current?.focus();
  }, [step]);

  useEffect(() => {
    if (wait === 0) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [wait]);

  // The address the code went to, once one has; until then, the one being typed.
  const address = sent?.to ?? email;

  function sendCode(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await answerOf(
        requestCode({ email: address, captchaToken: captcha }),
      );
      // A CAPTCHA token works once, so the next request gets a fresh widget.
      setCaptcha(null);
      setWidget((count) => count + 1);
      if (!result.ok) return setFailure(result);
      const at = Date.now();
      setFailure(null);
      setCode("");
      setSent({ to: address, at });
      setNow(at);
    });
  }

  function enterCode(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      // Once signed in, the action has already sent the browser on.
      const result = await answerOf(
        signInWithCode({ email: address, code, next }),
      );
      if (result && !result.ok) setFailure(result);
    });
  }

  const captchaCheck = (
    <Turnstile
      key={widget}
      siteKey={siteKey}
      nonce={nonce}
      onToken={setCaptcha}
    />
  );
  // The CAPTCHA is no field a message can sit beside, so its message takes the alert's place. Auth
  // checks it only once the address has passed, so it never comes with another field's message.
  const alert = failure && (
    <Banner tone="error">{failure.fields.captcha ?? failure.message}</Banner>
  );

  if (sent === null)
    return (
      <div className={styles.steps}>
        <h1 className={styles.title}>Sign in</h1>
        {alert || (notice && <Banner tone="error">{notice}</Banner>)}
        {otherWays}
        <form onSubmit={sendCode} noValidate className={styles.steps}>
          <TextField
            label="Email address"
            type="email"
            autoComplete="email"
            value={email}
            readOnly={pending}
            onChange={(event) => setEmail(event.target.value)}
            error={failure?.fields.email}
          />
          {captchaCheck}
          <Button type="submit" wide disabled={pending || !captcha}>
            {pending ? "Sending…" : "Send code"}
          </Button>
        </form>
      </div>
    );

  return (
    <div className={styles.steps}>
      <h1 ref={heading} tabIndex={-1} className={styles.title}>
        Enter your code
      </h1>
      <p>
        We&apos;ve emailed a six-digit code to <bdi>{sent.to}</bdi>. We&apos;ve
        also emailed you a sign-in link.
      </p>
      <form onSubmit={enterCode} noValidate className={styles.steps}>
        {alert}
        <TextField
          label="Code"
          inputMode="numeric"
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={failure?.fields.code}
        />
        <Button type="submit" wide disabled={pending}>
          Sign in
        </Button>
      </form>
      {wait > 0 ? (
        <p className={styles.hint}>You can get a new code in {wait} s.</p>
      ) : (
        <form onSubmit={sendCode} noValidate className={styles.steps}>
          {captchaCheck}
          <Button
            type="submit"
            variant="secondary"
            wide
            disabled={pending || !captcha}
          >
            Get a new code
          </Button>
        </form>
      )}
      <Button
        variant="text"
        onClick={() => {
          setSent(null);
          setFailure(null);
        }}
      >
        Use a different email
      </Button>
    </div>
  );
}
