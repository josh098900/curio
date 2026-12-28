// The one layout every email shares: Curio's name, a short text and one button, with the same words
// as plain text. It loads nothing, so opening an email tells nobody.
import type { EmailContent } from "./provider.ts";

type Email = {
  subject: string;
  paragraphs: string[];
  button: { label: string; link: string };
};

const BUTTON_STYLE = "display: inline-block; padding: 12px 20px; " +
  "background: #ff8a3d; color: #1c1216; font-weight: 700; text-decoration: none";

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);

/** Lays out an email from plain text, escaping all of it in the HTML, since people write titles. */
export function layout({ subject, paragraphs, button }: Email): EmailContent {
  const body = paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`);
  const link = escapeHtml(button.link);
  const label = escapeHtml(button.label);
  return {
    subject,
    html: `<!doctype html>
<html lang="en-GB">
  <body style="font-family: sans-serif; line-height: 1.5; color: #1b1b1f">
    <p style="font-size: 20px; font-weight: 700">Curio</p>
    ${body.join("\n    ")}
    <p><a href="${link}" style="${BUTTON_STYLE}">${label}</a></p>
  </body>
</html>
`,
    text: `${["Curio", ...paragraphs].join("\n\n")}

${button.label}:
${button.link}
`,
  };
}
