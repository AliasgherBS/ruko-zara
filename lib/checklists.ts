import type { DecisionType } from "./types";

// Expected terms per decision type. A good checklist is what makes
// "missing information" specific instead of generic (spec §15).
export type ChecklistItem = { key: string; label: string; kind?: "money" | "schedule" | "duration"; terms?: string[]; hint?: string };

export const CHECKLISTS: Record<DecisionType, ChecklistItem[]> = {
  job_offer: [
    { key: "employer", label: "Employer" },
    { key: "job_title", label: "Role" },
    { key: "salary", label: "Salary", kind: "money" },
    { key: "schedule", label: "Schedule", kind: "schedule" },
    { key: "overtime_policy", label: "Overtime policy", hint: "present ONLY if the document says how extra hours are paid or compensated; a line saying extra hours may be required is not an overtime policy (record it as extra_hours)" },
    { key: "probation_period", label: "Probation", kind: "duration", terms: ["probation"] },
    { key: "notice_period", label: "Notice period", kind: "duration", terms: ["notice"], hint: "the notice YOU must give; record the employer's notice separately as employer_notice" },
    { key: "annual_leave", label: "Paid leave", terms: ["leave", "holiday", "vacation"], hint: "the number of paid leave days, or the text that stands in for it" },
    { key: "benefits", label: "Benefits", terms: ["medical", "insurance", "benefit", "provident", "eobi"] },
    { key: "start_date", label: "Start date" },
    { key: "work_location", label: "Work location" },
    { key: "non_compete", label: "Non-compete / restrictions", terms: ["non-compete", "non compete", "restraint", "competitor"] },
    { key: "salary_review", label: "Salary review / increments", terms: ["increment", "review", "appraisal", "raise"] },
  ],
  rental: [
    { key: "monthly_rent", label: "Rent", kind: "money" },
    { key: "security_deposit", label: "Security deposit", kind: "money", terms: ["deposit", "security"] },
    { key: "advance_rent", label: "Advance rent", kind: "money", terms: ["advance"] },
    { key: "lease_term", label: "Lease term", kind: "duration" },
    { key: "rent_increase", label: "Rent increase", terms: ["increase", "increment", "escalat"] },
    { key: "notice_period", label: "Notice to leave", kind: "duration", terms: ["notice"] },
    { key: "early_termination", label: "Early termination", terms: ["terminat", "break"] },
    { key: "maintenance", label: "Repairs & maintenance", terms: ["repair", "maintenance"] },
    { key: "utilities", label: "Utilities", terms: ["utilit", "electricity", "gas", "water bill"] },
    { key: "deposit_refund", label: "Deposit refund terms", terms: ["refund", "return of deposit"] },
  ],
  purchase: [
    { key: "item", label: "Item" },
    { key: "price", label: "Price", kind: "money" },
    { key: "seller", label: "Seller" },
    { key: "delivery", label: "Delivery", terms: ["delivery", "shipping"] },
    { key: "warranty", label: "Warranty", terms: ["warranty", "guarantee"] },
    { key: "return_policy", label: "Returns", terms: ["return", "refund", "exchange"] },
    { key: "payment_terms", label: "Payment terms", terms: ["advance", "cash on delivery", "payment"] },
    { key: "condition", label: "Condition", terms: ["new", "used", "refurbished"] },
  ],
  bill: [
    { key: "biller", label: "Billed by" },
    { key: "amount_due", label: "Amount due", kind: "money" },
    { key: "due_date", label: "Due date" },
    { key: "billing_period", label: "Billing period" },
    { key: "late_fee", label: "Late payment charge", terms: ["late", "surcharge", "after due date"] },
    { key: "taxes", label: "Taxes", terms: ["tax", "gst", "sales tax"] },
    { key: "itemised_charges", label: "Itemised charges" },
  ],
  message: [
    { key: "sender", label: "Claimed sender" },
    { key: "request", label: "What it asks you to do" },
    { key: "deadline", label: "Deadline or urgency", terms: ["urgent", "today", "immediately", "within"] },
    { key: "payment_request", label: "Payment request", kind: "money", terms: ["pay", "fee", "transfer", "send"] },
    { key: "personal_info_request", label: "Personal info requested", terms: ["cnic", "otp", "pin", "password", "code", "account"] },
    { key: "link_or_contact", label: "Link or number given", terms: ["http", "www", "wa.me", "call"] },
    { key: "verifiable_reference", label: "Verifiable reference", terms: ["reference", "ticket", "case"] },
  ],
  subscription: [
    { key: "service", label: "Service" },
    { key: "price", label: "Price", kind: "money" },
    { key: "billing_cycle", label: "Billing cycle" },
    { key: "trial_terms", label: "Free trial terms", terms: ["trial"] },
    { key: "auto_renewal", label: "Auto-renewal", terms: ["renew"] },
    { key: "cancellation", label: "How to cancel", terms: ["cancel"] },
    { key: "price_change", label: "Price changes", terms: ["price change", "increase"] },
    { key: "refund_policy", label: "Refunds", terms: ["refund"] },
  ],
  other: [
    { key: "parties", label: "Parties" },
    { key: "key_amount", label: "Key amount", kind: "money" },
    { key: "key_dates", label: "Key dates" },
    { key: "obligations", label: "What you commit to" },
    { key: "termination", label: "How it ends", terms: ["terminat", "cancel", "end"] },
    { key: "penalties", label: "Penalties", terms: ["penalt", "fine", "charge"] },
  ],
};

export function checklistFor(t: DecisionType) {
  return CHECKLISTS[t] ?? CHECKLISTS.other;
}
