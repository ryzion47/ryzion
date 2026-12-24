/**
 * Turns a schema-validation failure into one sentence a person can act on.
 *
 * Server functions validate their input with Zod. When that fails, the error's message is the
 * raw issue list as JSON, and the UI printed it verbatim: an empty sign-in showed
 * `[ { "origin": "string", "code": "invalid_format", ... } ]` (QA 24 Dec, ISSUE-001/026).
 * A global function middleware (src/start.ts) runs every server-function error through here.
 */

type Issue = {
  code?: string;
  origin?: string;
  format?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  path?: (string | number)[];
  message?: string;
};

function isIssueList(v: unknown): v is Issue[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((i) => i && typeof i === "object" && ("code" in i || "message" in i))
  );
}

/** The issues behind a validation error, or null when it isn't one. */
export function validationIssues(err: unknown): Issue[] | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { issues?: unknown; message?: unknown };
  if (isIssueList(e.issues)) return e.issues;
  if (typeof e.message === "string") {
    const m = e.message.trim();
    if (m.startsWith("[") && m.endsWith("]")) {
      try {
        const parsed = JSON.parse(m);
        if (isIssueList(parsed)) return parsed;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function fieldName(path: Issue["path"]): string {
  const last = [...(path ?? [])].reverse().find((p) => typeof p === "string") as string | undefined;
  if (!last) return "This value";
  const words = last
    .replace(/_(inr|amount|id)$/i, (m) => (m.toLowerCase() === "_id" ? "" : m))
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "This value";
}

/** One readable sentence for the first issue. */
export function describeIssue(issue: Issue): string {
  const field = fieldName(issue.path);
  const min = issue.minimum !== undefined ? Number(issue.minimum) : undefined;
  const max = issue.maximum !== undefined ? Number(issue.maximum) : undefined;
  switch (issue.code) {
    case "invalid_format":
      if (issue.format === "email") return "Enter a valid email address.";
      if (issue.format === "url") return `${field} must be a valid link.`;
      if (issue.format === "uuid") return "That link looks incomplete. Please reopen it.";
      return `${field} isn't in the right format.`;
    case "too_small":
      if (issue.origin === "string" || issue.origin === "array") {
        return min !== undefined && min <= 1
          ? `${field} is required.`
          : `${field} must be at least ${min} characters.`;
      }
      if (min === 0) return `${field} can't be negative.`;
      return `${field} must be at least ${min}.`;
    case "too_big":
      if (issue.origin === "string") return `${field} is too long (max ${max} characters).`;
      return `${field} must be at most ${max}.`;
    case "invalid_type":
      return `${field} is required.`;
    default:
      return issue.message && !issue.message.startsWith("[")
        ? issue.message
        : `${field} isn't valid.`;
  }
}

/** A plain Error to rethrow in place of a validation failure, or null to leave the error alone. */
export function friendlyValidationError(err: unknown): Error | null {
  const issues = validationIssues(err);
  if (!issues) return null;
  return new Error(describeIssue(issues[0]));
}
