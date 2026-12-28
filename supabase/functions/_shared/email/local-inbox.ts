// The local stack's inbox (Mailpit), which keeps every email and sends none on. It has no
// idempotency keys, so a retry shows there twice.
import { postEmail } from "./post.ts";
import type { EmailMessage, EmailProvider } from "./provider.ts";

// The inbox as the served functions reach it, on the stack's own network.
const INBOX = "http://supabase_inbucket_curio:8025/api/v1/send";

export class LocalInboxEmailProvider implements EmailProvider {
  async send({ to, subject, html, text }: EmailMessage) {
    await postEmail(INBOX, {
      From: { Name: "Curio", Email: "curio@example.com" },
      To: [{ Email: to }],
      Subject: subject,
      HTML: html,
      Text: text,
    });
  }
}
