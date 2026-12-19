// Local development only (RZ_FIXTURES=1): canned model replies for the bundled
// sample offer letter, so the UI can be built without spending model calls.
// The deployed app never uses this.
import type { ModelAdapter } from "./model";

const EXTRACT = {
  facts: [
    { key: "employer", label: "Employer", status: "present", valueRaw: "Saffron Grid Technologies (Pvt) Ltd", quote: "We are pleased to offer you the position of Product Designer at Saffron Grid Technologies (Pvt) Ltd", page: 1, location: "paragraph 1", confidence: 0.95 },
    { key: "job_title", label: "Role", status: "present", valueRaw: "Product Designer", quote: "Subject: Offer of Employment - Product Designer", page: 1, location: "subject", confidence: 0.95 },
    { key: "salary", label: "Salary", status: "present", valueRaw: "PKR 150,000/month", quote: "Your gross salary will be PKR 150,000/month", page: 1, location: "paragraph 2", confidence: 0.95 },
    { key: "schedule", label: "Schedule", status: "present", valueRaw: "Monday through Saturday, 10:00 a.m. to 7:00 p.m.", quote: "Working days shall be Monday through Saturday, 10:00 a.m. to 7:00 p.m.", page: 2, location: "paragraph 1", confidence: 0.95 },
    { key: "overtime_policy", label: "Overtime policy", status: "not_stated", valueRaw: null, quote: null, page: null, location: null, confidence: 0.85 },
    { key: "probation_period", label: "Probation", status: "present", valueRaw: "three (3) months", quote: "You will be on probation for a period of three (3) months.", page: 1, location: "Probation", confidence: 0.9 },
    { key: "notice_period", label: "Notice period", status: "present", valueRaw: "Employee: two (2) months; Company: one (1) month or salary in lieu", quote: "the Employee shall give two (2) months' written notice of resignation. The Company may terminate employment with one (1) month's notice or salary in lieu of notice.", page: 2, location: "Notice period", confidence: 0.9 },
    { key: "annual_leave", label: "Paid leave", status: "present", valueRaw: "as per company policy", quote: "Leave entitlement will be as per company policy.", page: 1, location: "Leave and benefits", confidence: 0.85 },
    { key: "non_compete", label: "Non-compete", status: "present", valueRaw: "12 months, any competitor in Pakistan", quote: "For a period of twelve (12) months after leaving the Company, the Employee shall not join any competitor of the Company in Pakistan.", page: 2, location: "Confidentiality and restrictions", confidence: 0.9 },
    { key: "extra_hours", label: "Extra hours", status: "present", valueRaw: "occasionally required beyond these hours", quote: "You may occasionally be required to work beyond these hours to meet project deadlines.", page: 2, location: "paragraph 1", confidence: 0.9 },
    { key: "acceptance_deadline", label: "Reply by", status: "present", valueRaw: "18 December 2026", quote: "returning a copy of this letter by 18 December 2026", page: 2, location: "Acceptance", confidence: 0.9 },
    { key: "invented_bonus", label: "Joining bonus", status: "present", valueRaw: "PKR 50,000", quote: "A joining bonus of PKR 50,000 will be paid in your first month.", page: 1, location: "paragraph 3", confidence: 0.4 },
  ],
};

function ids(user: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of user.split("\n")) {
    if (!line.startsWith("{")) continue;
    try { const o = JSON.parse(line); if (o.id && o.key) out[o.key] = o.id; } catch {}
  }
  return out;
}

export const fixtureAdapter: ModelAdapter = {
  async complete({ stage, user }) {
    await new Promise((r) => setTimeout(r, 700));
    const u = typeof user === "string" ? user : JSON.stringify(user);
    if (stage === "Classify") return { data: { decisionType: "job_offer", title: "Job offer review" }, inputTokens: 900, outputTokens: 20 };
    if (stage === "Extract") return { data: EXTRACT, inputTokens: 2400, outputTokens: 900 };
    if (stage === "Analyse") {
      const id = ids(u);
      return {
        data: {
          verdictLine: "Clarify key terms before accepting",
          findings: [
            { category: "risk", title: "A 54-hour, six-day week with extra hours but no overtime terms", explanation: "The letter sets Monday to Saturday, 10 a.m. to 7 p.m., and says you may work beyond these hours. How extra hours are paid is not stated.", severity: "high", confidence: 0.8, factIds: [id.schedule, id.weekly_hours, id.extra_hours, id.overtime_policy].filter(Boolean) },
            { category: "risk", title: "Notice periods are uneven", explanation: "You give two months' notice; the company can end employment with one month's notice or pay in lieu.", severity: "medium", confidence: 0.8, factIds: [id.notice_period] },
            { category: "risk", title: "A 12-month restriction on joining competitors", explanation: "After leaving, you may not join any competitor in Pakistan for twelve months. Which companies count as competitors is not defined.", severity: "medium", confidence: 0.7, factIds: [id.non_compete] },
            { category: "missing_info", title: "Paid leave days are not stated", explanation: "Leave is 'as per company policy'; the number of days is not in this letter.", severity: "medium", confidence: 0.75, factIds: [id.annual_leave] },
            { category: "missing_info", title: "Overtime policy is not stated", explanation: "No clause says how hours beyond the schedule are compensated.", severity: "high", confidence: 0.8, factIds: [id.overtime_policy] },
            { category: "question", title: "Is Saturday attendance required every week, or on a rota?", explanation: "The schedule lists six working days.", severity: "medium", confidence: 0.7, factIds: [id.schedule] },
            { category: "question", title: "How are hours beyond 7 p.m. compensated, and how often do you expect them?", explanation: "Extra hours are mentioned without pay terms.", severity: "high", confidence: 0.7, factIds: [id.extra_hours, id.overtime_policy].filter(Boolean) },
            { category: "question", title: "Could the notice period be the same for both sides?", explanation: "Two months versus one month.", severity: "medium", confidence: 0.7, factIds: [id.notice_period] },
            { category: "question", title: "Could you share the leave policy, with the number of paid days?", explanation: "Leave refers to a policy not attached.", severity: "low", confidence: 0.7, factIds: [id.annual_leave] },
            { category: "risk", title: "The salary is well below market for this role", explanation: "Market data suggests designers earn more.", severity: "high", confidence: 0.4, factIds: [id.salary] },
          ],
        },
        inputTokens: 1500, outputTokens: 700,
      };
    }
    if (stage === "Verify") {
      const fids = [...u.matchAll(/"findingId":"(F\d+)"/g)].map((m) => m[1]);
      const verdicts = fids.map((f) => ({ findingId: f, verdict: f === "F10" ? "unsupported" : f === "F3" ? "overstated" : "supported", reason: f === "F10" ? "The evidence states the salary but contains nothing about market rates." : f === "F3" ? "The restriction is quoted, but the evidence does not show that 'competitor' is left undefined elsewhere." : "The quoted text states this directly." }));
      return { data: { verdicts }, inputTokens: 1200, outputTokens: 400 };
    }
    if (stage === "Ask") {
      const id = ids(u);
      return { data: { answerable: true, answer: "The letter leaves overtime pay and the number of leave days unstated, and the notice periods differ: two months from you, one month from the company. Those are the terms worth confirming in writing.", factIds: [id.overtime_policy, id.notice_period, id.annual_leave].filter(Boolean) }, inputTokens: 900, outputTokens: 120 };
    }
    return { data: { readable: true, text: "" }, inputTokens: 0, outputTokens: 0 };
  },
};
