# Personal Data Breach Runbook

**Status: DRAFT — pending legal review.** The timings and the notification form below are
drafted against the Digital Personal Data Protection Act, 2023 and the DPDP Rules. Both the
Board's prescribed reporting format and the exact deadlines must be confirmed with counsel
before this is relied on. See [DPDP_PROGRESS.md](DPDP_PROGRESS.md), open item **OI-2**.

Last updated: 2026-08-17

---

## 0. The rule in one line

Under s.8(6) of the DPDP Act, on becoming aware of a personal data breach we must notify **the
Data Protection Board of India** and **every affected Data Principal**. There is no materiality
threshold in the Act — unlike GDPR, a breach is not exempt because it is small or unlikely to
cause harm. **When in doubt, notify.**

`72 hours` is the working deadline this runbook is built around. Treat it as a hard ceiling
measured from **first awareness by anyone at Ryzion OS**, not from confirmation, not from the
end of the investigation.

> **Do not delay notification to finish investigating.** A partial notification on time,
> followed by an update, is correct. A complete notification on day five is not.

---

## 1. What counts as a breach

Any unauthorised processing, accidental disclosure, acquisition, sharing, use, alteration,
destruction, or loss of access to personal data that compromises its confidentiality, integrity
or availability. Concretely, for this system:

| Scenario                                                                          | Breach?                                                 |
| --------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Supabase service-role key leaked in a commit, log or client bundle                | **Yes** — total RLS bypass                              |
| A studio's client-portal PIN guessed or shared, exposing another couple's gallery | **Yes**                                                 |
| Media Worker token secret (`MEDIA_TOKEN_SECRET`) disclosed                        | **Yes** — signs any object URL                          |
| Face embeddings (`gallery_face_embeddings`) exfiltrated                           | **Yes** — biometric-derived identifiers                 |
| Guest list / RSVP data readable by a party that should not see it                 | **Yes**                                                 |
| Ransomware or accidental deletion making personal data unrecoverable              | **Yes** — loss of availability                          |
| B2 bucket made public, or CDN serving without token verification                  | **Yes**                                                 |
| A studio's own staff member misusing their legitimate access                      | **Yes**, and the studio is the Fiduciary — see §5       |
| Failed login attempts, blocked by rate limiting, no access gained                 | No                                                      |
| A vulnerability reported but with no evidence of exploitation                     | Not automatically — assess, and document the assessment |

**Our role changes who notifies.** For account/billing/usage data we are the Data Fiduciary and
we notify the Board and the individuals. For customer workspace content (guests, clients,
photos) the customer is the Data Fiduciary — **we notify the customer without undue delay and
support them**; they notify the Board and their Data Principals. Both paths are covered below.

---

## 2. Timeline

| When              | What                                                                                                    | Owner           |
| ----------------- | ------------------------------------------------------------------------------------------------------- | --------------- |
| **T+0**           | Anyone becomes aware. Log the time in UTC. This starts the clock.                                       | Whoever noticed |
| **T+0 → T+1h**    | Declare an incident. Name an Incident Lead. Open the log (§3).                                          | Incident Lead   |
| **T+1h → T+6h**   | Contain: rotate credentials, revoke sessions, close the hole. Preserve evidence _before_ destroying it. | Incident Lead   |
| **T+6h → T+24h**  | Scope: which tables, which rows, which individuals, which customers.                                    | Incident Lead   |
| **T+24h**         | Notify affected **customers** (where they are the Fiduciary) — template B.                              | Incident Lead   |
| **T+72h (hard)**  | Notify the **Data Protection Board** — template A. Notify affected **Data Principals** — template C.    | Incident Lead   |
| **T+72h → close** | Remediate, then write the post-incident review.                                                         | Incident Lead   |
| **Ongoing**       | Supplementary updates to the Board as facts firm up.                                                    | Incident Lead   |

**Do not let containment delay notification, and do not let notification delay containment.**
They run in parallel.

---

## 3. Step-by-step

### 3.1 Declare (T+0 → T+1h)

1. Record, in UTC: when we became aware, who noticed, and how.
2. Name one **Incident Lead**. Everything routes through them.
   Default: <!-- FILL --> `[FILL: named individual + phone]`, fallback `[FILL: deputy]`.
3. Start an incident log — an append-only file or doc. Every action, with a timestamp and an
   actor. This log is the evidence that we responded reasonably; write it as you go, because
   nobody reconstructs one accurately afterwards.
4. Do **not** discuss the incident on public channels, and do not post about it.

### 3.2 Contain (T+1h → T+6h)

Work down this list; skip only what is provably irrelevant.

- [ ] **Preserve evidence first** — snapshot logs (`security_events`, `audit_events`, Better
      Stack, Sentry, Vercel, Cloudflare) before rotating anything that would truncate them.
- [ ] Rotate `SUPABASE_SERVICE_ROLE_KEY` if there is any chance it is implicated.
- [ ] Rotate `MEDIA_TOKEN_SECRET` — this instantly invalidates every outstanding media URL.
      Expect gallery breakage; that is the correct trade.
- [ ] Rotate `B2_APPLICATION_KEY` / `BACKBLAZE_APPLICATION_KEY`, `RAZORPAY_KEY_SECRET`,
      `RAZORPAY_WEBHOOK_SECRET`, `CRON_SECRET`, `DERIVATIVES_WORKER_SECRET`, `OPENROUTER_API_KEY`
      as scope requires.
- [ ] Revoke Supabase sessions for affected users; force password reset if credentials are in scope.
- [ ] Re-key client-portal PINs for affected projects (`generateClientPin()` — see
      `src/lib/client-pin.ts`).
- [ ] If face data is implicated, consider suspending the AI photo finder platform-wide until scoped.
- [ ] Close the underlying hole. If it cannot be closed quickly, disable the feature.

### 3.3 Scope (T+6h → T+24h)

Answer these, in writing, even where the answer is "unknown at this time":

1. **What categories** of personal data? (identifiers, contact details, financial, biometric-derived, photographs, credentials)
2. **How many** Data Principals, and how many customer organisations?
3. **Which individuals** — enough to notify them. Query the affected tables by `organization_id` / `album_id` / date range.
4. **Was data exfiltrated, or only exposed?** Access logs, egress volumes, CDN logs.
5. **Is it still ongoing?**
6. **What is the likely harm?** Identity theft, financial loss, distress, physical safety (an
   exposed guest list with addresses is a real-world risk, not a theoretical one).
7. **For each affected record: are we the Fiduciary or the Processor?** This decides who notifies.

### 3.4 Notify (by T+72h)

- **Board of India** — template A.
- **Affected customers** where they are the Fiduciary — template B, as early as possible; they
  have their own clock to meet and it starts when we tell them.
- **Affected Data Principals** — template C, in clear plain language, sent individually where we
  hold an address. A notice on the website is a supplement, never a substitute.

### 3.5 Review (after close)

Within 14 days: a blameless post-incident review covering root cause, detection delay, response
timeline, what worked, what did not, and dated remediation actions with owners. Update
[SECURITY.md](SECURITY.md) and this runbook with what was learned.

---

## 4. Notification templates

> Fill every `[SQUARE BRACKET]`. Do not send a template with a bracket left in it. Where a fact
> is not yet known, write "Not yet established; we will update you by [DATE]" — never omit the
> field.

### Template A — to the Data Protection Board of India

**Submit via the Board's prescribed channel and format.**
`[FILL: confirm the Board's current submission channel and prescribed form — this template is a
content checklist, not the form itself]`

> **Subject:** Personal data breach notification — Ryzion OS — [INCIDENT REF]
>
> **1. Reporting entity**
> Ryzion OS, operated by Riyazat Jaffar Kazarani, sole proprietor, [FULL REGISTERED ADDRESS],
> Hyderabad, Telangana, India.
> Grievance Officer / contact: [NAME], [EMAIL], [PHONE].
>
> **2. Nature of the breach**
> [What happened, in plain terms. Unauthorised access / disclosure / alteration / loss of
> availability. The vector, if known.]
>
> **3. When**
> Occurred: [UTC TIMESTAMP or range]. Detected: [UTC TIMESTAMP]. Notified to the Board:
> [UTC TIMESTAMP]. Ongoing: [YES/NO].
>
> **4. Personal data affected**
> Categories: [e.g. name, email, phone, event details, photographs, facial embeddings].
> Approximate number of Data Principals: [N]. Approximate number of records: [N].
> Whether the data was encrypted or otherwise unintelligible: [YES/NO + detail].
>
> **5. Likely consequences**
> [Assessed harm to the Data Principals concerned.]
>
> **6. Measures taken and proposed**
> Containment: [ACTIONS + TIMESTAMPS]. Remediation: [ACTIONS + DATES].
> Measures to mitigate harm to Data Principals: [ACTIONS].
>
> **7. Notification to Data Principals**
> Method: [EMAIL / IN-APP / BOTH]. Sent or scheduled for: [TIMESTAMP]. Number notified: [N].
> [If not yet notified, state why and by when.]
>
> **8. Further information**
> [Anything else material. State clearly what remains under investigation and when the Board
> will receive an update.]

### Template B — to an affected customer (they are the Data Fiduciary)

> **Subject:** Security incident affecting your Ryzion OS workspace — action needed
>
> Hello [CUSTOMER NAME],
>
> We are writing to tell you about a security incident affecting personal data in your Ryzion OS
> workspace. We are telling you promptly because, for the data your clients and guests give you,
> **you are the Data Fiduciary under the DPDP Act** — which means the obligation to notify the
> Data Protection Board and the affected individuals sits with you. We will help you do it.
>
> **What happened.** [PLAIN DESCRIPTION.]
>
> **When.** We became aware at [UTC TIMESTAMP]. The incident [is contained / is ongoing].
>
> **What data of yours is affected.** [CATEGORIES]. Approximately [N] records, relating to
> approximately [N] individuals in your workspace. [ATTACH OR LINK THE RECORD LIST.]
>
> **What we have done.** [CONTAINMENT ACTIONS WITH TIMESTAMPS.]
>
> **What you need to do.**
>
> 1. Notify the Data Protection Board of India — your clock runs from this email. We have
>    prepared the factual sections you need; see the attached summary.
> 2. Notify the affected individuals in your workspace. A draft is attached; edit it as you see fit.
> 3. [ANY ACTION SPECIFIC TO THEM — reset PINs, re-issue gallery links, review team access.]
>
> **What we will do next.** [REMEDIATION + DATE OF NEXT UPDATE.]
>
> We are sorry. Your dedicated contact for this incident is [NAME], [EMAIL], [PHONE] — please use
> them rather than the general inbox, at any hour.
>
> [NAME], Ryzion OS

### Template C — to an affected Data Principal (individual)

Plain language. No jargon, no hedging, no "out of an abundance of caution".

> **Subject:** Your personal information was involved in a security incident
>
> Hello [NAME],
>
> We are writing to tell you that some of your personal information held in Ryzion OS — the
> software used by [BUSINESS NAME] to run [EVENT / SERVICE] — was involved in a security
> incident. We are sorry.
>
> **What happened.** [ONE OR TWO PLAIN SENTENCES.]
>
> **When.** This happened on [DATE]. We found out on [DATE].
>
> **What information about you was involved.** [SPECIFIC LIST — e.g. "your name, your email
> address, and your RSVP for the event on 12 March". Be specific; vagueness reads as concealment.]
>
> **What information was not involved.** [e.g. "No payment card details. We never hold them —
> our payment provider does."]
>
> **What this could mean for you.** [HONEST ASSESSMENT — e.g. "You may receive phishing emails
> that reference the event by name and appear to know you were a guest."]
>
> **What we have done.** [CONTAINMENT, IN PLAIN TERMS.]
>
> **What you can do.**
>
> - [SPECIFIC, ACTIONABLE STEPS — change a password, be wary of messages referencing the event.]
> - Ask us what we hold about you, or ask us to erase it: https://ryzionos.com/data-request
>
> **Questions or a complaint.** Write to our Grievance Officer at [EMAIL]. If you are not
> satisfied with our response, you may complain to the Data Protection Board of India.
>
> [NAME], Ryzion OS

---

## 5. Who notifies whom — quick reference

| Data involved                                       | Fiduciary           | We notify                    | They notify           |
| --------------------------------------------------- | ------------------- | ---------------------------- | --------------------- |
| Ryzion OS account, billing, usage                   | **Ryzion OS**       | Board + the affected user    | —                     |
| Studio's clients, leads, projects                   | The studio          | The studio (template B)      | Board + their clients |
| Wedding guests, RSVPs, meal preferences             | The studio / couple | The customer (template B)    | Board + the guests    |
| Event photographs and face embeddings               | The studio          | The customer (template B)    | Board + the guests    |
| Ryzion OS internal logs containing user identifiers | **Ryzion OS**       | Board + affected individuals | —                     |

Where a single incident spans both columns — which is likely, since one leaked service-role key
reaches everything — **run both paths.**

---

## 6. Contacts

| Role                              | Who                            | How                                  |
| --------------------------------- | ------------------------------ | ------------------------------------ |
| Incident Lead                     | `[FILL: name]`                 | `[FILL: phone]`                      |
| Deputy                            | `[FILL: name]`                 | `[FILL: phone]`                      |
| Grievance Officer                 | `[FILL: name]`                 | hello@ryzionos.com                   |
| Legal counsel (DPDP)              | `[FILL: firm + named partner]` | `[FILL]`                             |
| Data Protection Board of India    | —                              | `[FILL: current filing channel]`     |
| Supabase support                  | —                              | `[FILL: plan-level support channel]` |
| Cloudflare / Backblaze / Razorpay | —                              | `[FILL: account-level escalation]`   |

**These must be filled before this runbook is any use.** At 2 a.m. on the day of a breach,
nobody is going to work out who to call from first principles.
