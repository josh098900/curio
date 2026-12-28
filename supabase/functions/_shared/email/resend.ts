// Resend over its HTTP API, without the SDK: one call.
import { postEmail } from "./post.ts";
import type { EmailMessage, EmailProvider } from "./provider.ts";

type Settings = { apiKey: string; from: string };

export class ResendEmailProvider implements EmailProvider {
  // A true private field, so logging the provider can't print the key.
  #settings: Settings;

  constructor(settings: Settings) {
    this.#settings = settings;
  }

  async send(
    { to, subject, html, text }: EmailMessage,
    idempotencyKey: string,
  ) {
    const { apiKey, from } = this.#settings;
    await postEmail(
      "https://api.resend.com/emails",
      { from, to: [to], subject, html, text },
      {
        Authorization: `Bearer ${apiKey}`,
        // Resend answers a repeat within 24 hours as it did the first time, and sends nothing.
        "Idempotency-Key": idempotencyKey,
        // Resend refuses a request without one.
        "User-Agent": "curio/1.0",
      },
    );
  }
}
