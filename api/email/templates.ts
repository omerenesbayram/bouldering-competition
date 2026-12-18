// The texts of the emails the API sends, in English and Turkish. An email is written in the
// language the form was filled in (docs/04-architecture.md, "Email").
//
// These are the only translated sentences in api/: the pages translate everything else from
// error codes, but an email has no page around it.

import type { Email } from "./send-email";

type Locale = "en" | "tr";

// Plain text in, safe HTML out: a name like "<b>" must show as typed, not as markup.
function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// The email with the confirmation link (decision 30).
export function confirmSignupEmail(options: {
  to: string;
  locale: Locale;
  firstName: string;
  editionName: string;
  link: string;
  hours: number;
}): Email {
  const { to, locale, firstName, editionName, link, hours } = options;

  const lines =
    locale === "tr"
      ? {
          subject: `${editionName}: kaydını onayla`,
          hello: `Merhaba ${firstName},`,
          body: `${editionName} kaydını tamamlamak için bu bağlantıyı aç ve "Kaydımı onayla" düğmesine bas:`,
          expiry: `Bağlantı ${hours} saat geçerlidir ve bir kez kullanılabilir.`,
          ignore: "Bu formu sen doldurmadıysan bu e-postayı yok sayabilirsin; kayıt yapılmaz.",
        }
      : {
          subject: `${editionName}: confirm your sign-up`,
          hello: `Hello ${firstName},`,
          body: `To complete your sign-up for ${editionName}, open this link and press "Confirm my sign-up":`,
          expiry: `The link works for ${hours} hours and only once.`,
          ignore: "If you did not fill in the form, you can ignore this email; nobody is registered.",
        };

  return {
    to,
    subject: lines.subject,
    text: [lines.hello, "", lines.body, link, "", lines.expiry, lines.ignore].join("\n"),
    html: [
      `<p>${escapeHtml(lines.hello)}</p>`,
      `<p>${escapeHtml(lines.body)}</p>`,
      `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
      `<p>${escapeHtml(lines.expiry)}<br>${escapeHtml(lines.ignore)}</p>`,
    ].join("\n"),
  };
}

// Sent instead of a link when the email already has an entry in this edition (decision 34): the
// page says "check your email" either way, so it never reveals who signed up.
export function alreadyRegisteredEmail(options: {
  to: string;
  locale: Locale;
  firstName: string;
  editionName: string;
  bib: number;
}): Email {
  const { to, locale, firstName, editionName, bib } = options;

  const lines =
    locale === "tr"
      ? {
          subject: `${editionName}: zaten kayıtlısın`,
          hello: `Merhaba ${firstName},`,
          body: `Bu e-posta adresiyle ${editionName} için zaten bir kayıt var. Göğüs numaran: ${bib}.`,
          desk: "Bir şeyi değiştirmen gerekiyorsa masadaki görevlilere söyleyebilirsin.",
          ignore: "Formu sen doldurmadıysan bu e-postayı yok sayabilirsin.",
        }
      : {
          subject: `${editionName}: you are already registered`,
          hello: `Hello ${firstName},`,
          body: `This email address is already signed up for ${editionName}. Your bib number is ${bib}.`,
          desk: "If something needs changing, tell the staff at the desk.",
          ignore: "If you did not fill in the form, you can ignore this email.",
        };

  return {
    to,
    subject: lines.subject,
    text: [lines.hello, "", lines.body, lines.desk, "", lines.ignore].join("\n"),
    html: [
      `<p>${escapeHtml(lines.hello)}</p>`,
      `<p>${escapeHtml(lines.body)}<br>${escapeHtml(lines.desk)}</p>`,
      `<p>${escapeHtml(lines.ignore)}</p>`,
    ].join("\n"),
  };
}
