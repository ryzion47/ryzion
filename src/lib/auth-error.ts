/**
 * Turns a Supabase auth error into something a user can act on.
 *
 * Supabase surfaces a failed SMTP send as a 500 with an empty body, so `error.message`
 * comes back as the literal string "{}" and the UI rendered that verbatim. A user staring
 * at "{}" has no idea whether they typed the wrong address, hit a rate limit, or whether
 * the mail server is down — and neither does whoever they report it to.
 */
export function authErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const raw =
    typeof err === "string" ? err : ((err as { message?: unknown } | null)?.message ?? "");
  const message = typeof raw === "string" ? raw.trim() : "";

  // "{}", "[object Object]" and "" are all Supabase telling us nothing useful.
  if (!message || message === "{}" || message === "[object Object]") {
    const status = (err as { status?: number } | null)?.status;
    if (status === 500) {
      // Almost always the configured SMTP provider rejecting or timing out.
      return "We could not send that email right now. Please try again in a few minutes, or contact support if it keeps happening.";
    }
    if (status === 429) {
      return "Too many attempts. Please wait a minute and try again.";
    }
    return fallback;
  }

  return message;
}
