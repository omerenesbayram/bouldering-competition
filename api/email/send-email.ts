// Sending email (decision 33).
//
// Every email the API sends goes through one function with this shape, so the way it is sent
// can be swapped in one place. Locally nothing leaves the machine: the email is printed in the
// server log, link included, so you can click it while testing. A real email service is chosen
// together with hosting (docs/later.md).
//
// The tests pass their own sender to createApi() that keeps the emails in a list, so they can
// read the link out of it.

export type Email = {
  to: string;
  subject: string;
  text: string; // plain-text version, readable in any mail program
  html: string;
};

export type SendEmail = (email: Email) => Promise<void>;

export const logEmail: SendEmail = async (email) => {
  console.log(
    [
      "",
      "=== Email (not sent: printed because no email service is set up) ===",
      `To:      ${email.to}`,
      `Subject: ${email.subject}`,
      "",
      email.text,
      "=====================================================================",
      "",
    ].join("\n"),
  );
};
