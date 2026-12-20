import fs from "node:fs";
import path from "node:path";
import {
  hashPassword,
  resolveAllowedBranchId,
  signKioskToken,
  signSessionToken,
  verifyKioskToken,
  verifyPassword,
  verifySessionToken,
} from "../src/lib/auth.ts";
import { toCsv } from "../src/lib/domain.ts";
import { getDb } from "../src/lib/db.ts";
import { ADDRESS_MAX_FAILURES, GymRepository, LOGIN_LOCK_MS, LOGIN_MAX_FAILURES } from "../src/lib/repository.ts";

let passed = 0;
const failed: string[] = [];

function check(condition: boolean, label: string): void {
  if (condition) {
    passed++;
    console.log(`[PASS] ${label}`);
  } else {
    failed.push(label);
    console.error(`[FAIL] ${label}`);
  }
}

async function main() {
  const hash = hashPassword("secret-pass");
  check(verifyPassword("secret-pass", hash), "scrypt password hash verifies valid password");
  check(!verifyPassword("wrong-pass", hash), "scrypt password hash rejects invalid password");

  const db = await getDb(":memory:");
  const repo = new GymRepository(db);

  const admin = await repo.authenticate("admin@tohlda.ph", "tohlda-admin");
  const staff1 = await repo.authenticate("branch1@tohlda.ph", "tohlda-staff1");
  const staff2 = await repo.authenticate("branch2@tohlda.ph", "tohlda-staff2");
  const badLogin = await repo.authenticate("admin@tohlda.ph", "bad-password");

  check(admin !== null && admin.role === "admin" && admin.branchId === null, "Admin authenticates with all-branch scope");
  check(staff1 !== null && staff1.role === "staff" && staff1.branchId === 1, "Branch 1 staff authenticates locked to Branch 1");
  check(staff2 !== null && staff2.role === "staff" && staff2.branchId === 2, "Branch 2 staff authenticates locked to Branch 2");
  check(badLogin === null, "Invalid password rejected");

  const token = signSessionToken(staff1!);
  const verified = verifySessionToken(token);
  check(verified !== null && verified.email === "branch1@tohlda.ph", "HMAC session token signs and verifies");
  check(verifySessionToken(token + "tamper") === null, "Tampered session token rejected");

  check(resolveAllowedBranchId(staff1!, "all") === 1, "RBAC prevents staff from escalating to all branches");
  check(resolveAllowedBranchId(staff1!, "2") === 1, "RBAC prevents Branch 1 staff from reading Branch 2");
  check(resolveAllowedBranchId(admin!, "all") === null, "Admin can view combined branches");
  check(resolveAllowedBranchId(admin!, "2") === 2, "Admin can filter to Branch 2");

  const combined = await repo.getDashboard(null);
  const b1 = await repo.getDashboard(1);
  const b2 = await repo.getDashboard(2);

  check(combined.counts.total === 10, "Combined Admin view sees all 10 seeded members across both branches");
  check(b1.counts.total === 6 && b2.counts.total === 4, "Branch 1 (6) and Branch 2 (4) partition members accurately");
  check(combined.branchBreakdown.length === 2, "Admin combined view computes 2-branch breakdown");
  check(combined.counts.expiring7d >= 1 && combined.counts.expiring3d >= 1 && combined.counts.expiresToday >= 1, "Flags 7-day, 3-day, and expires-today members");
  check(combined.counts.expiredUnrenewed === 2, "Flags expired unrenewed members");
  check(combined.counts.inactive30d === 2, "Auto-detects 30+ day inactive members");

  let crossBranchBlocked = false;
  try {
    await repo.recordCheckin({ query: "TG-2001", allowedBranchId: 1, recordedBy: staff1!.id });
  } catch {
    crossBranchBlocked = true;
  }
  check(crossBranchBlocked, "Branch 1 staff cannot check in a Branch 2 member");

  const ci1 = await repo.recordCheckin({ query: "TG-1004", allowedBranchId: 1, recordedBy: staff1!.id });
  check(!ci1.duplicate && !ci1.member.isInactive30Days, "Check-in clears 30-day inactive status");
  const ci2 = await repo.recordCheckin({ query: "TG-1004", allowedBranchId: 1, recordedBy: staff1!.id });
  check(ci2.duplicate, "Duplicate check-in within 10 minutes blocked");

  const created = await repo.registerMember({
    branchId: 2,
    fullName: "Elena Cruz",
    phone: "09170001122",
    email: "elena@example.ph",
    planType: "monthly",
    startsOn: "2026-12-18",
    notes: "Test member",
    recordedBy: staff2!.id,
  });
  check(created.branchId === 2 && created.memberCode.startsWith("TG-2"), "New member registered in Branch 2");

  const renewed = await repo.renewMember({
    memberId: created.id,
    allowedBranchId: 2,
    planType: "annual",
    recordedBy: staff2!.id,
  });
  check(renewed.member.isReturning && renewed.member.planType === "annual", "Renewal extends cycle and marks member returning");

  const run1 = await repo.runAutomatedReminders(null);
  const run2 = await repo.runAutomatedReminders(null);
  check(run1.dispatched >= 4, `Initial automated reminder run dispatched ${run1.dispatched} emails`);
  check(run2.dispatched === 0 && run2.skippedAlreadySent === run1.dispatched, "Second reminder run is idempotent with 0 duplicates");

  const csv = await repo.exportMembersCsv(null);
  check(csv.startsWith("\uFEFFMember Code,Full Name,Branch"), "CSV export includes UTF-8 BOM for Excel and Google Sheets");

  const backup = await repo.exportFullBackupJson();
  check(typeof backup.exportedAt === "string" && (backup.counts as { branches: number }).branches === 2, "Full JSON backup exports both branches and tables");

  const rejects = async (fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      return false;
    } catch {
      return true;
    }
  };

  const keys = ["ip:test", "acct:lock@tohlda.ph"];
  for (let i = 0; i < LOGIN_MAX_FAILURES; i++) await repo.recordLoginFailure(keys, 1_000_000);
  check((await repo.checkLoginThrottle(keys, 1_000_500)) > 0, "Five failed sign-ins lock the account and address");
  check((await repo.checkLoginThrottle(keys, 1_000_000 + LOGIN_LOCK_MS + 1)) === 0, "Sign-in lock expires after the lock period");
  await repo.clearLoginFailures(keys);
  check((await repo.checkLoginThrottle(keys, 1_000_500)) === 0, "Clearing failures lifts the lock");
  for (let i = 0; i < LOGIN_MAX_FAILURES; i++) await repo.recordLoginFailure(["ip:shared-desk"], 2_000_000);
  check((await repo.checkLoginThrottle(["ip:shared-desk"], 2_000_500)) === 0, "One account's wrong passwords do not lock a shared front-desk address");
  for (let i = 0; i < ADDRESS_MAX_FAILURES; i++) await repo.recordLoginFailure(["ip:shared-desk"], 2_000_000);
  check((await repo.checkLoginThrottle(["ip:shared-desk"], 2_000_500)) > 0, "A flood from one address is still locked");
  await repo.clearLoginFailures(["ip:shared-desk"]);

  check(await rejects(() => repo.createStaff({ email: "weak@tohlda.ph", password: "short", fullName: "Weak", role: "staff", branchId: 1 })), "Short staff passwords are rejected");
  check(await rejects(() => repo.createStaff({ email: "x@tohlda.ph", password: "long-enough-pass", fullName: "X", role: "staff", branchId: 99 })), "Staff cannot be assigned to a branch that does not exist");

  const extraId = await repo.createStaff({ email: "extra@tohlda.ph", password: "Correct-horse-9", fullName: "Extra Desk", role: "staff", branchId: 1 });
  await repo.changeOwnPassword(extraId, "Correct-horse-9", "Different-pass-77");
  check((await repo.authenticate("extra@tohlda.ph", "Different-pass-77")) !== null, "Staff can change their own password");
  check(await rejects(() => repo.changeOwnPassword(extraId, "wrong-current", "Another-pass-123")), "Password change needs the current password");
  await repo.toggleStaffActive(extraId, false, admin!.id);
  check((await repo.getSessionUser(extraId)) === null, "A deactivated account loses its session immediately");
  check((await repo.authenticate("extra@tohlda.ph", "Correct-horse-9")) === null, "A deactivated account cannot sign in");
  check(await rejects(() => repo.toggleStaffActive(admin!.id, false, staff1!.id)), "The last active admin cannot be disabled");
  check((await repo.authenticate("extra@tohlda.ph", "Different-pass-77")) === null, "A deactivated account stays locked out after a password change");

  check(await rejects(() => repo.registerMember({ branchId: 1, fullName: "Bad Date", phone: "", email: "", planType: "monthly", startsOn: "2026-02-31", notes: "", recordedBy: admin!.id })), "Impossible start dates are rejected");
  check(await rejects(() => repo.registerMember({ branchId: 1, fullName: "Bad Mail", phone: "", email: "nope", planType: "monthly", startsOn: "", notes: "", recordedBy: admin!.id })), "Invalid member email is rejected");
  check(await rejects(() => repo.registerMember({ branchId: 77, fullName: "Ghost Branch", phone: "", email: "", planType: "monthly", startsOn: "", notes: "", recordedBy: admin!.id })), "Members cannot be added to a missing branch");
  check(await rejects(() => repo.registerMember({ branchId: 1, fullName: "Dup Phone", phone: "0917 000 1122", email: "", planType: "monthly", startsOn: "", notes: "", recordedBy: admin!.id })), "A phone number is unique across members");

  const second = await repo.registerMember({ branchId: 1, fullName: "Code Check", phone: "", email: "", planType: "monthly", startsOn: "", notes: "", recordedBy: admin!.id });
  const third = await repo.registerMember({ branchId: 1, fullName: "Code Check Two", phone: "", email: "", planType: "monthly", startsOn: "", notes: "", recordedBy: admin!.id });
  check(second.memberCode !== third.memberCode && /^TG-1\d{3}$/.test(second.memberCode), "Member codes are unique and derived from the row id");

  check(await rejects(() => repo.recordCheckin({ query: "an", allowedBranchId: null, recordedBy: admin!.id })), "An ambiguous name does not check in the wrong member");
  check(await rejects(() => repo.recordCheckin({ query: "%", allowedBranchId: null, recordedBy: admin!.id })), "Wildcard characters do not match every member");

  const pin = await repo.issueMemberPin(created.id, 2);
  check(/^\d{6}$/.test(pin), "Issued member PIN is six digits");
  check(await rejects(() => repo.issueMemberPin(created.id, 1)), "Staff cannot issue a PIN for another branch");
  check((await repo.authenticateMember(created.memberCode, pin))?.id === created.id, "Member code and PIN identify the member");
  check((await repo.authenticateMember("0917-000-1122", pin))?.id === created.id, "Phone number and PIN identify the member");
  check((await repo.authenticateMember(created.memberCode, "000000")) === null, "A wrong PIN is rejected");
  check((await repo.authenticateMember(second.memberCode, "123456")) === null, "A member with no PIN cannot check in");

  const kioskHit = await repo.kioskCheckin(created.memberCode, pin, 2);
  check(kioskHit !== null && kioskHit.firstName === "Elena" && !kioskHit.duplicate, "Kiosk check-in records attendance and returns only the first name");
  const kioskAgain = await repo.kioskCheckin(created.memberCode, pin, 2);
  check(kioskAgain !== null && kioskAgain.duplicate, "Kiosk repeat check-in within 10 minutes is a duplicate");
  check((await repo.kioskCheckin(created.memberCode, pin, 1)) === null, "A kiosk in another branch refuses the member");

  const kioskToken = signKioskToken({ branchId: 2, version: 1 });
  check(verifyKioskToken(kioskToken)?.branchId === 2, "Kiosk token signs and verifies");
  check(verifyKioskToken(kioskToken + "x") === null, "Tampered kiosk token is rejected");
  check(verifySessionToken(kioskToken) === null, "A kiosk token is not accepted as a staff session");
  const v1 = await repo.getKioskVersion();
  check((await repo.bumpKioskVersion()) === v1 + 1, "Revoking kiosks bumps the kiosk version");

  const hostile = toCsv(["Name"], [["=HYPERLINK(\"http://evil\")"], ["+1 555"], ["fine"]]);
  check(hostile.includes("'=HYPERLINK") && hostile.includes("'+1 555") && hostile.includes("\r\nfine"), "CSV export neutralizes spreadsheet formulas");
  check(JSON.stringify(backup).includes("pin_hash") === false && JSON.stringify(backup).includes("password_hash") === false, "Backup never includes password or PIN hashes");

  const prevEnv = { env: process.env.NODE_ENV, secret: process.env.SESSION_SECRET };
  Object.assign(process.env, { NODE_ENV: "production" });
  delete process.env.SESSION_SECRET;
  check(await rejects(async () => signSessionToken(staff1!)), "Production refuses to sign sessions without SESSION_SECRET");
  Object.assign(process.env, { NODE_ENV: prevEnv.env ?? "test" });
  if (prevEnv.secret) process.env.SESSION_SECRET = prevEnv.secret;

  const photoBytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]);
  const photo = `data:image/jpeg;base64,${photoBytes.toString("base64")}`;
  const signupBase = { branchId: 1, fullName: "Rafael Dizon", phone: "09175550001", email: "", planInterest: "monthly", note: "", photo, consent: true };

  check(await rejects(() => repo.createSignupRequest({ ...signupBase, consent: false })), "A sign-up needs the photo notice to be accepted");
  check(await rejects(() => repo.createSignupRequest({ ...signupBase, photo: "" })), "A sign-up needs a photo");
  check(await rejects(() => repo.createSignupRequest({ ...signupBase, photo: "data:image/jpeg;base64," + Buffer.alloc(4000, 1).toString("base64") })), "A photo that is not a JPEG is rejected");
  check(await rejects(() => repo.createSignupRequest({ ...signupBase, phone: "", email: "" })), "A sign-up needs a phone or an email");
  check(await rejects(() => repo.createSignupRequest({ ...signupBase, branchId: 55 })), "A sign-up for a missing branch is rejected");

  const t1 = await repo.createSignupRequest(signupBase);
  const t2 = await repo.createSignupRequest({ ...signupBase, fullName: "Tessa Uy", phone: "09175550002" });
  const t3 = await repo.createSignupRequest({ ...signupBase, branchId: 2, fullName: "Nico Lim", phone: "09175550003" });
  check((await repo.listSignupRequests(1, false)).length === 2, "Branch 1 staff see only Branch 1 tickets");
  check((await repo.listSignupRequests(null, false)).length === 3 && (await repo.countOpenSignups(null)) === 3, "Admin sees tickets from every branch");
  check((await repo.getSignupPhoto(t1, 1)) !== null, "A ticket's photo can be read by its own branch");
  check(await rejects(() => repo.getSignupPhoto(t3, 1)), "Staff cannot read another branch's ticket photo");
  check(await rejects(() => repo.approveSignup({ id: t3, allowedBranchId: 1, planType: "monthly", startsOn: "", staffId: staff1!.id })), "Staff cannot approve another branch's ticket");

  await repo.startSignupReview(t1, 1, staff1!.id);
  check((await repo.listSignupRequests(1, false)).find((r) => r.id === t1)?.status === "reviewing", "A ticket moves to reviewing");
  const approved = await repo.approveSignup({ id: t1, allowedBranchId: 1, planType: "annual", startsOn: "", staffId: staff1!.id });
  check(approved.member.fullName === "Rafael Dizon" && approved.member.planType === "annual" && /^\d{6}$/.test(approved.pin), "Approving a ticket registers the member and issues a PIN");
  check((await repo.getMemberPhoto(approved.member.id, 1)) !== null && (await repo.getSignupPhoto(t1, 1)) === null, "The photo moves from the ticket to the member");
  check(await rejects(() => repo.approveSignup({ id: t1, allowedBranchId: 1, planType: "annual", startsOn: "", staffId: staff1!.id })), "A closed ticket cannot be approved twice");
  check((await repo.kioskCheckin(approved.member.memberCode, approved.pin, 1))?.firstName === "Rafael", "An approved member can check in at the kiosk straight away");

  await repo.declineSignup(t2, 1, staff1!.id, "Duplicate of an existing member");
  check((await repo.getSignupPhoto(t2, 1)) === null && (await repo.listSignupRequests(1, true)).find((r) => r.id === t2)?.status === "declined", "Declining a ticket deletes its photo");

  const dupe = await repo.createSignupRequest({ ...signupBase, fullName: "Phone Clash", phone: "0917 000 1122" });
  check(await rejects(() => repo.approveSignup({ id: dupe, allowedBranchId: 1, planType: "monthly", startsOn: "", staffId: staff1!.id })), "Approval fails when the phone number belongs to another member");
  check((await repo.listSignupRequests(1, false)).find((r) => r.id === dupe)?.status === "reviewing", "A failed approval leaves the ticket open for the front desk");

  const old = new Date(Date.now() + 40 * 86_400_000);
  check((await repo.purgeStaleSignups(old)) >= 1 && (await repo.listSignupRequests(null, false)).length === 0, "Tickets older than 30 days are closed and their photos erased");

  const sessAdmin = await repo.getSessionUser(admin!.id);
  const staleToken = signSessionToken(sessAdmin!);
  check((await repo.getSessionUser(admin!.id, verifySessionToken(staleToken)!.sessionVersion))?.id === admin!.id, "A fresh session token matches the account's session version");
  const victimId = await repo.createStaff({ email: "victim@tohlda.ph", password: "Strong-desk-4242", fullName: "Victim Desk", role: "staff", branchId: 1 });
  const victimSession = await repo.getSessionUser(victimId);
  const victimToken = signSessionToken(victimSession!);
  await repo.resetStaffPassword(victimId, "Reset-pass-98765");
  check((await repo.getSessionUser(victimId, verifySessionToken(victimToken)!.sessionVersion)) === null, "Resetting a password ends the old sessions");
  await repo.changeOwnPassword(victimId, "Reset-pass-98765", "Fresh-pass-13579");
  check((await repo.getSessionUser(victimId, verifySessionToken(victimToken)!.sessionVersion)) === null, "Changing a password keeps old tokens dead");

  const renewTarget = await repo.registerMember({ branchId: 1, fullName: "Renew Twice", phone: "", email: "", planType: "monthly", startsOn: "", notes: "", recordedBy: admin!.id });
  await repo.renewMember({ memberId: renewTarget.id, allowedBranchId: 1, planType: "monthly", recordedBy: admin!.id });
  check(await rejects(() => repo.renewMember({ memberId: renewTarget.id, allowedBranchId: 1, planType: "monthly", recordedBy: admin!.id })), "A double click cannot renew the same member twice");
  const later = new Date(Date.now() + 60_000);
  await repo.renewMember({ memberId: renewTarget.id, allowedBranchId: 1, planType: "monthly", recordedBy: admin!.id, now: later });
  check(true, "A deliberate second renewal after the cooldown is allowed");

  const looked = await repo.findMemberForLogin(created.memberCode);
  const byPhone = await repo.findMemberForLogin("0917 000 1122");
  check(looked !== null && byPhone !== null && looked.id === byPhone.id, "Code and phone resolve to the same member for throttling");

  // TOHLDA paper form fields, 5 packages, consumable sessions, waiver, and Daily Log Time Out
  const fullProfile = await repo.registerMember({
    branchId: 1,
    fullName: "Marco Bautista",
    phone: "09178889900",
    email: "marco.b@example.ph",
    dateOfBirth: "1996-05-14",
    address: "123 Rizal St., Makati",
    medicalConditions: "Mild asthma",
    allergies: "Peanuts",
    emergencyContactName: "Liza Bautista",
    emergencyContactPhone: "09178889901",
    waiverAcceptedAt: "2026-12-01 09:00:00",
    memberTier: "non_member",
    annualEnrolledOn: "2026-01-10",
    annualExpiresOn: "2027-01-10",
    planType: "quarterly",
    startsOn: "2026-12-01",
    notes: "Paper registration form test",
    recordedBy: staff1!.id,
  });
  check(
    fullProfile.planType === "quarterly" &&
      fullProfile.expiresOn === "2027-03-01" &&
      fullProfile.dateOfBirth === "1996-05-14" &&
      fullProfile.age !== null &&
      fullProfile.age >= 29 &&
      fullProfile.address === "123 Rizal St., Makati" &&
      fullProfile.medicalConditions === "Mild asthma" &&
      fullProfile.allergies === "Peanuts" &&
      fullProfile.emergencyContactName === "Liza Bautista" &&
      fullProfile.emergencyContactPhone === "09178889901" &&
      fullProfile.memberTier === "non_member" &&
      fullProfile.annualEnrolledOn === "2026-01-10" &&
      fullProfile.annualExpiresOn === "2027-01-10" &&
      fullProfile.waiverAcceptedAt !== "",
    "Full TOHLDA registration form fields and 3 Months package round-trip accurately"
  );

  const semi = await repo.registerMember({
    branchId: 1,
    fullName: "Carla Santos",
    phone: "09178889902",
    email: "",
    planType: "semiannual",
    startsOn: "2026-12-01",
    notes: "",
    recordedBy: staff1!.id,
  });
  check(semi.planType === "semiannual" && semi.expiresOn === "2027-06-01", "6 Months package computes +6 months expiry");

  const consumableMember = await repo.registerMember({
    branchId: 1,
    fullName: "Paolo Reyes",
    phone: "09178889903",
    email: "",
    planType: "consumable",
    consumableSessions: 2,
    startsOn: "2026-12-18",
    notes: "",
    recordedBy: staff1!.id,
  });
  check(
    consumableMember.planType === "consumable" &&
      consumableMember.sessionsTotal === 2 &&
      consumableMember.sessionsRemaining === 2 &&
      consumableMember.state === "active",
    "Consumable package initializes session count and active state"
  );

  const c1 = await repo.recordCheckin({
    query: consumableMember.memberCode,
    allowedBranchId: 1,
    recordedBy: staff1!.id,
    now: new Date("2026-12-20T09:00:00+08:00"),
  });
  check(c1.member.sessionsRemaining === 1 && c1.member.state === "active", "Consumable check-in decrements remaining sessions");

  const c2 = await repo.recordCheckin({
    query: consumableMember.memberCode,
    allowedBranchId: 1,
    recordedBy: staff1!.id,
    now: new Date("2026-12-20T11:00:00+08:00"),
  });
  check(c2.member.sessionsRemaining === 0 && c2.member.state === "expired", "Consumable package expires when remaining sessions hit 0");

  const detailBeforeOut = await repo.getMemberDetail(consumableMember.id, 1);
  const latestAttId = detailBeforeOut?.attendance[0]?.id;
  check(typeof latestAttId === "number" && detailBeforeOut?.attendance[0]?.checked_out_at === "", "Attendance check-in starts with blank Time Out");
  check(await rejects(() => repo.recordCheckout(latestAttId!, 2)), "Branch 2 staff cannot record Time Out for a Branch 1 log");
  const outRes = await repo.recordCheckout(latestAttId!, 1, new Date("2026-12-20T12:30:00+08:00"));
  check(outRes.checkedOutAt === "2026-12-20 12:30:00", "Daily Log Time Out records checkout timestamp");
  const attCsv = await repo.exportAttendanceCsv(1);
  check(attCsv.includes("Time Out") && attCsv.includes("2026-12-20 12:30:00"), "Attendance CSV export includes Time Out column and value");

  const membersCsv2 = await repo.exportMembersCsv(1);
  check(
    membersCsv2.includes("Date of Birth") &&
      membersCsv2.includes("Emergency Contact") &&
      membersCsv2.includes("Waiver Accepted") &&
      membersCsv2.includes("123 Rizal St., Makati"),
    "Members CSV export includes TOHLDA registration profile columns"
  );

  const kioskFullId = await repo.createSignupRequest({
    ...signupBase,
    fullName: "Bea Alonzo",
    phone: "09178889910",
    dateOfBirth: "1998-08-20",
    address: "456 Ayala Ave., Makati",
    medicalConditions: "None",
    allergies: "Dust",
    emergencyContactName: "Ana Alonzo",
    emergencyContactPhone: "09178889911",
    planInterest: "semiannual",
  });
  const approvedFull = await repo.approveSignup({
    id: kioskFullId,
    allowedBranchId: 1,
    planType: "semiannual",
    startsOn: "2026-12-20",
    staffId: staff1!.id,
  });
  check(
    approvedFull.member.dateOfBirth === "1998-08-20" &&
      approvedFull.member.address === "456 Ayala Ave., Makati" &&
      approvedFull.member.allergies === "Dust" &&
      approvedFull.member.emergencyContactName === "Ana Alonzo" &&
      approvedFull.member.waiverAcceptedAt !== "",
    "Approving a kiosk sign-up copies DOB, address, medical, emergency contact, and waiver timestamp"
  );

  const cssFiles = [
    path.join(process.cwd(), "public", "assets", "app.css"),
    ...fs
      .readdirSync(path.join(process.cwd(), "public", "assets", "css"))
      .filter((f) => f.endsWith(".css"))
      .map((f) => path.join(process.cwd(), "public", "assets", "css", f)),
  ];
  const cssText = cssFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  check(!cssText.includes("transition: all"), "CSS avoids transition: all");
  check(!cssText.includes("scale(0)"), "CSS avoids scale(0) entry animations");
  check(cssText.includes("tabular-nums"), "CSS applies tabular-nums to counters");
  check(cssText.includes("@media (hover: hover) and (pointer: fine)"), "CSS gates hover states for touch devices");

  console.log(`\nVerification summary: ${passed} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
