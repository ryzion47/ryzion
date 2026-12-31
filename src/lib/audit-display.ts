// Plain-language rendering of audit_events rows for the superadmin console. The activity stream
// and Security tab printed the raw code and JSON — `onboard_studio_selected
// {"studio_name":"QA Lens Studio"}`, `subscription_upgrade {..."performed_by":"e429769c-…"}` — and
// the dashboard showed a time with no date, so 24 Dec sat above 29 Oct (QA 31 Dec, ISSUE-097).

const EVENT_LABELS: Record<string, string> = {
  signup_completed: "Account created",
  onboard_studio_selected: "Studio onboarding started",
  onboard_invitation_selected: "Invitation onboarding started",
  invite_accepted: "Team invite accepted",
  subscription_upgrade: "Plan changed",
  purchase_granted: "Purchase granted",
  plan_pricing_updated: "Plan pricing updated",
  module_visibility_changed: "Modules changed for a user",
  impersonation_started: "Impersonation started",
  impersonation_ended: "Impersonation ended",
  payment_succeeded: "Payment received",
  payment_failed: "Payment failed",
};

const DETAIL_LABELS: Record<string, string> = {
  studio_name: "Studio",
  slug: "Address",
  new_plan: "New plan",
  old_plan: "Old plan",
  plan: "Plan",
  plan_code: "Plan",
  reason: "Reason",
  target_email: "User",
  email: "Email",
  item: "Item",
  amount: "Amount",
  role: "Role",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "onboard_studio_selected" → "Studio onboarding started"; unknown codes → "Some event code". */
export function auditEventLabel(eventType: string | null | undefined): string {
  const code = String(eventType ?? "").trim();
  if (!code) return "Event";
  if (EVENT_LABELS[code]) return EVENT_LABELS[code];
  const words = code.replace(/[_.-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Up to `max` readable "Label: value" pairs from an event's details. Internal ids (uuids, *_id,
 * performed_by) and empty values are left out; long values are cut short.
 */
export function auditEventSummary(details: unknown, max = 3): string {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const parts: string[] = [];
  for (const [key, raw] of Object.entries(details as Record<string, unknown>)) {
    if (parts.length >= max) break;
    if (raw === null || raw === undefined || raw === "") continue;
    if (key === "performed_by" || key.endsWith("_id") || key === "id") continue;
    if (typeof raw === "object") continue;
    const value = String(raw);
    if (UUID.test(value)) continue;
    const label =
      DETAIL_LABELS[key] ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
    parts.push(`${label}: ${value.length > 60 ? `${value.slice(0, 57)}…` : value}`);
  }
  return parts.join(" · ");
}

/** "24 Dec, 3:32 pm" — always with the date. */
export function auditEventWhen(iso: string | null | undefined): string {
  const d = new Date(String(iso ?? ""));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
