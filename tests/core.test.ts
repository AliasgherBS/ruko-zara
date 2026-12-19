import { test } from "node:test";
import assert from "node:assert/strict";
import { ground } from "../lib/ground.ts";
import { parseMoney, parseSchedule, parseDuration, annualise } from "../lib/parse.ts";

const SRC = `Offer of Employment\n\nYour gross salary will be PKR 150,000/month, paid on the last working day.\n\nWorking days shall be Monday through Saturday, 10:00 a.m. to 7:00 p.m.\nEither party may end this agreement with one (1) month’s written notice.`;

test("ground: exact match maps back to original offsets", () => {
  const q = "Working days shall be Monday through Saturday, 10:00 a.m. to 7:00 p.m.";
  const r = ground(q, SRC);
  assert.equal(r.grounded, true);
  if (r.grounded) assert.equal(SRC.slice(r.charStart, r.charEnd), q);
});

test("ground: whitespace, case and smart quotes are tolerated", () => {
  const r = ground("either party may end this agreement with one (1) month's   written notice", SRC);
  assert.equal(r.grounded, true);
  if (r.grounded) assert.ok(!r.fuzzy);
});

test("ground: light OCR drift is matched fuzzily", () => {
  const r = ground("Your gross salary wi11 be PKR 150,000/month, paid on the last working day.", SRC);
  assert.equal(r.grounded, true);
  if (r.grounded) assert.equal(r.fuzzy, true);
});

test("ground: an invented quote is rejected", () => {
  assert.equal(ground("Overtime is paid at 1.5 times the hourly rate.", SRC).grounded, false);
  assert.equal(ground("Your salary will be PKR 250,000/month", SRC).grounded, false);
});

test("money: monthly PKR and annualising", () => {
  const m = parseMoney("PKR 150,000/month");
  assert.deepEqual(m, { amount: 150000, currency: "PKR", period: "month" });
  assert.equal(annualise(m!)!.amount, 1_800_000);
  assert.deepEqual(parseMoney("Rs. 1,50,000 per month"), { amount: 150000, currency: "PKR", period: "month" });
  assert.equal(parseMoney("$4.99 a month")!.amount, 4.99);
  assert.equal(parseMoney("1.5 lakh monthly")!.amount, 150000);
});

test("schedule: days range and times give weekly hours", () => {
  const s = parseSchedule("Monday through Saturday, 10:00 a.m. to 7:00 p.m.");
  assert.equal(s!.days.length, 6);
  assert.equal(s!.hoursPerDay, 9);
  assert.equal(s!.weeklyHours, 54);
  assert.equal(parseSchedule("Mon–Fri 9am-6pm")!.weeklyHours, 45);
  assert.equal(parseSchedule("5 days a week, 09:00 to 17:30")!.weeklyHours, 42.5);
});

test("duration", () => {
  assert.deepEqual(parseDuration("one (1) month’s written notice"), { value: 1, unit: "month", days: 30 });
  assert.equal(parseDuration("3 months probation")!.days, 90);
});

import { calibrate } from "../lib/language.ts";
test("calibrate: softens banned words without mangling phrases", () => {
  assert.equal(calibrate("This could enable identity fraud.")!.text, "This could enable identity theft.");
  assert.equal(calibrate("This looks like a scam message.")!.text, "This looks like a suspicious message.");
  assert.equal(calibrate("It is safe to sign."), null);
});

import { tidyQuestion } from "../lib/language.ts";
test("tidyQuestion turns a polite request into a sentence", () => {
  assert.equal(tidyQuestion("Please confirm the leave days?"), "Please confirm the leave days.");
  assert.equal(tidyQuestion("Could you confirm the leave days?"), "Could you confirm the leave days?");
});
