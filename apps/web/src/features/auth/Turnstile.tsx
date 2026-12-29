"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { reportBrowserError } from "@/shared/browser-errors";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import styles from "./Turnstile.module.css";

const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/**
 * Cloudflare Turnstile, the CAPTCHA Auth checks before it emails a code. Its script loads only
 * here, with the page's nonce (WEB-ACT-12), and each token it gives works once, so the form mounts
 * a fresh widget for each request. When the widget fails, or its script doesn't load, an alert says
 * so, with a way to try again.
 */
export function Turnstile({
  siteKey,
  nonce,
  onToken,
}: {
  siteKey: string;
  nonce?: string;
  onToken: (token: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<"widget" | "script" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const container = box.current;
    if (!ready || !container || !window.turnstile) return;
    let widget: string;
    try {
      widget = window.turnstile.render(container, {
        sitekey: siteKey,
        callback: (token: string) => {
          // Turnstile may try again by itself after an error.
          setFailed(null);
          onToken(token);
        },
        "expired-callback": () => onToken(null),
        "error-callback": () => {
          onToken(null);
          setFailed("widget");
        },
        theme: "auto",
      });
    } catch (error) {
      // It throws on a site key that can't be one, which would take the whole page with it.
      reportBrowserError(error);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Its one failure not told by callback.
      setFailed("widget");
      return;
    }
    return () => window.turnstile?.remove(widget);
  }, [ready, siteKey, onToken, attempt]);

  function tryAgain() {
    // next/script never loads an address a second time, even one that failed, so a script that
    // didn't load needs the page loaded again.
    if (failed === "script") return window.location.reload();
    setFailed(null);
    setAttempt((count) => count + 1);
  }

  return (
    <>
      <Script
        src={SCRIPT}
        nonce={nonce}
        onReady={() => setReady(true)}
        onError={() => setFailed("script")}
      />
      {failed !== "script" && <div ref={box} className={styles.widget} />}
      {failed && (
        <>
          <Banner tone="error">The check didn&apos;t finish.</Banner>
          <Button variant="secondary" onClick={tryAgain}>
            Try again
          </Button>
        </>
      )}
    </>
  );
}
