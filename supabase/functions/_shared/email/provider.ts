// Email behind one interface, so callers never depend on Resend directly and one setting swaps in
// the developer's own address or the local inbox (NFR-MAI-02).

/** What an email says, whoever it goes to. */
export type EmailContent = { subject: string; html: string; text: string };

export type EmailMessage = EmailContent & { to: string };

export interface EmailProvider {
  /** Sends one email. Through Resend, a retry with the same key never sends a second one. */
  send(message: EmailMessage, idempotencyKey: string): Promise<void>;
}
