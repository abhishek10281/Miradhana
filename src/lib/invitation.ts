/** Writes the invitation an owner sends from their own mailbox. Pure; Miradhana sends no email itself. */

/** What the invitation needs to say: who it's for, the address of this Miradhana, and whether they bring their own database. */
export interface Invitation {
  email: string;
  site: string;
  ownDatabase: boolean;
}

/** The invitation as links: `gmail` opens it ready-written in Gmail, `mail` in the computer's own mail app. */
export function invitationLinks({ email, site, ownDatabase }: Invitation): { gmail: string; mail: string } {
  const subject = "You're invited to Miradhana";
  const body = [
    "Hi,",
    "You're invited to Miradhana, a planner for mutual funds, stocks and your budget.",
    `Open ${site} and choose Sign in with Google. Use this Google account: ${email}`,
    ...(ownDatabase ? ["Your data stays in a database of your own. After you sign in, paste the address of an empty MySQL, MariaDB or Postgres database in Settings → Database."] : []),
  ].join("\n\n");
  const encoded = encodeURIComponent;
  return {
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encoded(email)}&su=${encoded(subject)}&body=${encoded(body)}`,
    mail: `mailto:${encoded(email)}?subject=${encoded(subject)}&body=${encoded(body.replaceAll("\n", "\r\n"))}`,
  };
}
