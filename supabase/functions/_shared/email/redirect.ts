// Every email to the developer instead, so a project without a verified domain, or with test data,
// can't email anyone else.
import type { EmailMessage, EmailProvider } from "./provider.ts";
import type { ResendEmailProvider } from "./resend.ts";

export class RedirectEmailProvider implements EmailProvider {
  #resend: ResendEmailProvider;
  #developer: string;

  constructor(resend: ResendEmailProvider, developer: string) {
    this.#resend = resend;
    this.#developer = developer;
  }

  async send(message: EmailMessage, idempotencyKey: string) {
    await this.#resend.send({
      ...message,
      to: this.#developer,
      subject: `[To ${message.to}] ${message.subject}`,
    }, idempotencyKey);
  }
}
