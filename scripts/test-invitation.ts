/** The ready-written invitation (src/lib/invitation.ts). */
import { invitationLinks } from "../src/lib/invitation";

let failed = 0;
const ok = (condition: boolean, label: string) => {
  console.log(`${condition ? "ok  " : "FAIL"} ${label}`);
  if (!condition) failed++;
};

const links = invitationLinks({ email: "you+plan@example.com", site: "https://planner.example.com", ownDatabase: true });
const gmail = new URL(links.gmail).searchParams;
ok(gmail.get("to") === "you+plan@example.com", "Gmail: the address survives, plus sign included");
ok(Boolean(gmail.get("body")?.includes("https://planner.example.com") && gmail.get("body")?.includes("MySQL")), "Gmail: says where to sign in and that they bring a database");
const mail = new URL(links.mail);
ok(decodeURIComponent(mail.pathname) === "you+plan@example.com" && Boolean(mail.searchParams.get("body")?.includes("\r\n")), "mail app: the address and line breaks survive");
const smuggled = new URL(invitationLinks({ email: "you@example.com&bcc=other@example.com", site: "https://planner.example.com", ownDatabase: false }).mail);
ok(!smuggled.searchParams.has("bcc"), "mail app: an odd address can't add recipients");
ok(!new URL(invitationLinks({ email: "you@example.com", site: "https://planner.example.com", ownDatabase: false }).gmail).searchParams.get("body")?.includes("MySQL"), "a shared database: nothing about bringing one");
process.exit(failed ? 1 : 0);
