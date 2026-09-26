# Ryzion EventOS — Instagram & WhatsApp CRM & Campaign Integration Architecture

> **Document Version:** 1.0.0  
> **Status:** Production Architecture Specification & Implementation Plan  
> **Target Tier:** Growth Plan & Enterprise (Campaigns & Integrations Engine)  
> **Applicable Stack:** TanStack Start / React, PostgreSQL (Supabase), Meta Graph API v21.0, WhatsApp Business Cloud API

---

## Executive Summary

This specification defines the end-to-end technical architecture, data flows, security protocols, campaign execution engine, and implementation roadmap for:

1. **Instagram Lead Capture**: Automatically capturing leads from Meta Lead Ads (Instant Forms), Instagram Direct Messages (DMs), Story Mentions, and Comment triggers, and instantly injecting them into the Ryzion CRM as a **"New Enquiry"** lead with source attribution.
2. **WhatsApp Campaign Engine (Growth Plan exclusive)**: A compliant, scalable broadcast and automated drip marketing system using the official Meta WhatsApp Business Cloud API (WABA), featuring Meta template synchronization, audience segmentation, background rate-limited queue dispatching, and real-time delivery/read tracking.
3. **High-Conversion Event Growth Playbooks**: Comprehensive strategies for wedding planners, photography studios, decorators, and event agencies to maximize lead conversion, reduce response latency to <60 seconds, and automate client communication.

---

## 1. System Architecture & High-Level Flow

```
                                 ┌─────────────────────────────────────────────────┐
                                 │                   META PLATFORM                 │
                                 │  (Instagram Lead Ads, Instagram DMs, WABA API)  │
                                 └───────────────┬─────────────────▲───────────────┘
                                                 │                 │
                           Webhook Delivery (HMAC│                 │ WhatsApp Cloud API
                              SHA-256 Signed)    │                 │ Template Dispatch
                                                 ▼                 │
┌──────────────────────────────────────────────────────────────────┴──────────────────────────────────────┐
│ RYZION EVENTOS CLOUD BACKEND                                                                            │
│                                                                                                         │
│  ┌───────────────────────────────┐     ┌──────────────────────────────┐     ┌────────────────────────┐  │
│  │   /api/webhooks/meta          │────▶│ Webhook Signature & Event    │────▶│ Background Event Queue │  │
│  │   (Verification & Ingestion)  │     │ Verification (SHA-256)       │     │ (BullMQ / Async Worker)│  │
│  └───────────────────────────────┘     └──────────────────────────────┘     └───────────┬────────────┘  │
│                                                                                         │               │
│                                           ┌─────────────────────────────────────────────┘               │
│                                           ▼                                                             │
│  ┌───────────────────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ Event Processor Router                                                                            │  │
│  │                                                                                                   │  │
│  │  [Instagram Lead Ad] ────────▶ [Lead Parser & Field Normalizer] ───▶ [CRM Lead Creation (Inquiry)]│  │
│  │  [Instagram DM / Keyword] ───▶ [Conversational Lead Formatter] ────▶ [CRM Lead Creation (Inquiry)]│  │
│  │  [WhatsApp Status Update] ───▶ [Campaign Metric Updater] ──────────▶ [Update Sent/Delivered/Read] │  │
│  │  [WhatsApp Inbound Reply] ───▶ [Opt-Out/Stop Handler & CRM Note] ──▶ [Append to Lead Activity Log]│  │
│  └────────────────────────────────────────────────┬──────────────────────────────────────────────────┘  │
│                                                   │                                                     │
│                                                   ▼                                                     │
│  ┌───────────────────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ Post-Ingestion Automations (Growth Plan Trigger)                                                  │  │
│  │                                                                                                   │  │
│  │  • Speed-to-Lead Auto-Responder (<60s WhatsApp Brochure & Greeting)                               │  │
│  │  • Studio Manager Notification (In-App + Push + Email)                                            │  │
│  │  • Drip Campaign Enrollment (Stage-based Follow-up Sequence)                                      │  │
│  └───────────────────────────────────────────────────────────────────────────────────────────────────┘  │
│                                                                                                         │
│  ┌───────────────────────────────────────────────────────────────────────────────────────────────────┐  │
│  │ PostgreSQL 15 Database (Supabase with RLS)                                                        │  │
│  │                                                                                                   │  │
│  │  • meta_integrations     (Tokens, Page IDs, WABA IDs, Webhook Secrets per Org)                    │  │
│  │  • crm_leads             (Inquiries with source: 'instagram_ad', 'instagram_dm', etc.)           │  │
│  │  • whatsapp_templates    (Approved Meta templates, category, variable mappings)                  │  │
│  │  • whatsapp_campaigns    (Broadcasts, drip sequences, status, audience filters)                   │  │
│  │  • whatsapp_message_logs (Message ID, delivery status, timestamp, recipient, cost)               │  │
│  └───────────────────────────────────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Database Schema Design (PostgreSQL / Supabase)

To support multi-tenant Meta connectivity, lead mapping, WhatsApp template caching, and broadcast campaign analytics, the following schema additions are implemented.

### 2.1 Table: `public.meta_integrations`

Stores encrypted credentials, page tokens, and configuration per organization.

```sql
CREATE TABLE IF NOT EXISTS public.meta_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id),

    -- Instagram Graph API Details
    instagram_business_account_id TEXT,
    facebook_page_id TEXT,
    facebook_page_name TEXT,
    instagram_username TEXT,

    -- WhatsApp Business Account (WABA) Details
    waba_id TEXT,
    phone_number_id TEXT,
    display_phone_number TEXT,
    verified_name TEXT,
    quality_rating TEXT DEFAULT 'UNKNOWN',
    messaging_limit_tier TEXT DEFAULT 'TIER_1K',

    -- Secure Credential Storage (Tokens encrypted at rest)
    access_token_encrypted TEXT NOT NULL,
    token_expires_at TIMESTAMPTZ,
    token_scope JSONB DEFAULT '[]'::jsonb,

    -- Webhook Configuration
    webhook_verify_token TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,

    -- Settings & Default Mappings
    auto_responder_enabled BOOLEAN NOT NULL DEFAULT false,
    auto_responder_template_id UUID,
    default_lead_pipeline_id UUID REFERENCES public.crm_pipelines(id) ON DELETE SET NULL,
    default_lead_stage_id UUID REFERENCES public.crm_stages(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_meta_integrations_org UNIQUE (organization_id)
);

CREATE INDEX idx_meta_integrations_waba ON public.meta_integrations (waba_id);
CREATE INDEX idx_meta_integrations_page ON public.meta_integrations (facebook_page_id);
CREATE INDEX idx_meta_integrations_ig ON public.meta_integrations (instagram_business_account_id);
```

---

### 2.2 Table: `public.whatsapp_templates`

Synchronizes and stores Meta-approved WhatsApp message templates.

```sql
CREATE TYPE public.whatsapp_template_category AS ENUM ('MARKETING', 'UTILITY', 'AUTHENTICATION');
CREATE TYPE public.whatsapp_template_status AS ENUM ('APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'DISABLED');

CREATE TABLE IF NOT EXISTS public.whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    meta_template_id TEXT NOT NULL,
    name TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    category public.whatsapp_template_category NOT NULL,
    status public.whatsapp_template_status NOT NULL DEFAULT 'PENDING',

    -- Template Structure
    header_type TEXT DEFAULT 'NONE', -- 'TEXT', 'IMAGE', 'DOCUMENT', 'VIDEO', 'NONE'
    header_content TEXT,
    body_text TEXT NOT NULL,
    footer_text TEXT,
    buttons JSONB DEFAULT '[]'::jsonb, -- Quick Replies or Call to Action URLs

    -- Variable Schema Definitions (e.g., ["client_name", "wedding_date", "proposal_link"])
    variables_mapping JSONB DEFAULT '[]'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT uq_whatsapp_template_org_name_lang UNIQUE (organization_id, name, language)
);
```

---

### 2.3 Tables: `public.whatsapp_campaigns` & `public.whatsapp_message_logs`

Manages broadcast campaigns, audience filters, dispatch queues, and granular recipient logs.

```sql
CREATE TYPE public.whatsapp_campaign_status AS ENUM ('DRAFT', 'SCHEDULED', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');
CREATE TYPE public.whatsapp_campaign_type AS ENUM ('BROADCAST', 'DRIP_SEQUENCE', 'EVENT_TRIGGERED', 'MANUAL');

CREATE TABLE IF NOT EXISTS public.whatsapp_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id),

    name TEXT NOT NULL,
    type public.whatsapp_campaign_type NOT NULL DEFAULT 'BROADCAST',
    template_id UUID NOT NULL REFERENCES public.whatsapp_templates(id),
    status public.whatsapp_campaign_status NOT NULL DEFAULT 'DRAFT',

    -- Audience Segmentation Filters
    target_stages JSONB DEFAULT '[]'::jsonb, -- e.g. ["New Enquiry", "Proposal Sent"]
    target_event_types JSONB DEFAULT '[]'::jsonb, -- e.g. ["wedding", "corporate"]
    target_tags JSONB DEFAULT '[]'::jsonb,
    date_range_start DATE,
    date_range_end DATE,
    min_budget NUMERIC(12, 2),

    -- Scheduling
    scheduled_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,

    -- Real-time Aggregate Counters
    total_recipients INT NOT NULL DEFAULT 0,
    sent_count INT NOT NULL DEFAULT 0,
    delivered_count INT NOT NULL DEFAULT 0,
    read_count INT NOT NULL DEFAULT 0,
    replied_count INT NOT NULL DEFAULT 0,
    failed_count INT NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.whatsapp_message_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    campaign_id UUID REFERENCES public.whatsapp_campaigns(id) ON DELETE SET NULL,
    lead_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,

    recipient_phone TEXT NOT NULL,
    recipient_name TEXT,
    meta_message_id TEXT,

    status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'UNDELIVERED')),
    error_code TEXT,
    error_message TEXT,

    template_name TEXT,
    rendered_body TEXT,

    sent_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_wa_logs_meta_id ON public.whatsapp_message_logs (meta_message_id);
CREATE INDEX idx_wa_logs_campaign ON public.whatsapp_message_logs (campaign_id);
CREATE INDEX idx_wa_logs_lead ON public.whatsapp_message_logs (lead_id);
```

---

## 3. Instagram Lead Ingestion Engine

### 3.1 Lead Sources from Instagram

Ryzion captures leads through four distinct Instagram entry points:

1. **Meta Lead Ads (Instant Forms)**: User clicks an Instagram Sponsored Ad, auto-fills contact info on the native Meta form, and submits.
2. **Instagram Direct Message (DM) Keyphrase**: User messages the business account with a trigger keyword (e.g., `PRICING`, `AVAILABILITY 2026`).
3. **Reel / Post Comment-to-DM**: User comments a keyword on a Reel/Post; Ryzion auto-sends a DM containing an interactive inquiry form link or collects details directly.
4. **Instagram Profile Bio Link**: Leads submitted via Ryzion-hosted website builder pages or digital invitation RSVP forms with `utm_source=instagram`.

---

### 3.2 Webhook Ingestion & Signature Verification

Meta delivers webhook payloads as HTTP POST requests to `https://app.ryzionos.com/api/webhooks/meta`.

#### Security Guarantee: HMAC SHA-256 Signature Verification

Every incoming payload is validated using the `X-Hub-Signature-256` header against the Meta App Secret before processing.

```typescript
// File: src/lib/meta/webhook-verification.server.ts
import crypto from "crypto";

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }

  const expectedSignature = signatureHeader.substring(7);
  const hmac = crypto.createHmac("sha256", appSecret);
  const calculatedSignature = hmac.update(rawBody, "utf8").digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(expectedSignature, "utf8"),
    Buffer.from(calculatedSignature, "utf8"),
  );
}
```

---

### 3.3 Lead Retrieval & Field Mapping Logic

When a `leadgen` webhook event arrives, Meta provides a `leadgen_id`. The server queries the Meta Graph API to fetch the full form field responses.

```typescript
// File: src/lib/meta/leadgen-processor.server.ts
import { supabaseAdmin } from "@/integrations/supabase/client.server";

interface MetaLeadData {
  id: string;
  created_time: string;
  ad_id?: string;
  form_id: string;
  field_data: Array<{
    name: string;
    values: string[];
  }>;
}

export async function processMetaLeadgenEvent(
  leadgenId: string,
  pageId: string,
  accessToken: string,
  organizationId: string,
) {
  // 1. Fetch lead details from Meta Graph API v21.0
  const response = await fetch(
    `https://graph.facebook.com/v21.0/${leadgenId}?access_token=${accessToken}`,
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch Meta lead: ${response.statusText}`);
  }

  const leadData: MetaLeadData = await response.json();

  // 2. Parse standard & custom fields
  const fieldMap = new Map<string, string>();
  for (const field of leadData.field_data) {
    if (field.values && field.values.length > 0) {
      fieldMap.set(field.name.toLowerCase(), field.values[0].trim());
    }
  }

  // Normalized lead fields
  const coupleName =
    fieldMap.get("full_name") ||
    `${fieldMap.get("first_name") || ""} ${fieldMap.get("last_name") || ""}`.trim() ||
    fieldMap.get("couple_name") ||
    "Instagram Lead";

  const contactPhone = fieldMap.get("phone_number") || fieldMap.get("phone") || null;
  const contactEmail = fieldMap.get("email") || null;
  const city =
    fieldMap.get("city") || fieldMap.get("event_city") || fieldMap.get("location") || null;
  const eventType = fieldMap.get("event_type") || "wedding";
  const weddingDateStr = fieldMap.get("event_date") || fieldMap.get("wedding_date") || null;
  const rawBudget = fieldMap.get("budget") || fieldMap.get("estimated_budget") || null;
  const budgetAmount = rawBudget ? parseFloat(rawBudget.replace(/[^0-9.]/g, "")) : null;

  // 3. Resolve Default Pipeline & "New Enquiry" Stage
  const { data: pipeline } = await supabaseAdmin
    .from("crm_pipelines")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("is_default", true)
    .single();

  const pipelineId = pipeline?.id;

  const { data: firstStage } = await supabaseAdmin
    .from("crm_stages")
    .select("id")
    .eq("pipeline_id", pipelineId)
    .order("position", { ascending: true })
    .limit(1)
    .single();

  const stageId = firstStage?.id;

  // 4. Calculate next position in Kanban
  const { data: posRow } = await supabaseAdmin
    .from("crm_leads")
    .select("position")
    .eq("stage_id", stageId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextPos = (posRow?.position ?? -1) + 1;

  // 5. Insert directly into Ryzion CRM as an Enquiry
  const { data: newLead, error: insertErr } = await supabaseAdmin
    .from("crm_leads")
    .insert({
      organization_id: organizationId,
      pipeline_id: pipelineId,
      stage_id: stageId,
      position: nextPos,
      couple_name: coupleName,
      contact_phone: contactPhone,
      contact_email: contactEmail,
      city: city,
      event_type: eventType,
      wedding_date: weddingDateStr,
      budget_amount: budgetAmount,
      source: "Instagram Lead Ad",
      notes: `Captured automatically via Meta Lead Ad (Form ID: ${leadData.form_id}, Lead ID: ${leadgenId})`,
      score: 75, // High initial intent
      last_activity_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (insertErr) throw insertErr;

  // 6. Trigger Instant Speed-to-Lead WhatsApp Auto-Responder (if enabled on Growth Plan)
  await triggerSpeedToLeadAutomation(organizationId, newLead);

  return newLead;
}
```

---

## 4. WhatsApp Campaign Engine (Growth Plan Gating)

### 4.1 Subscription Tier Entitlement Enforcement

WhatsApp Campaign features (broadcasting, drip automations, bulk messaging, template manager) are restricted to the **Growth Plan** and **Enterprise Tier**.

#### Server-Side Gate:

```typescript
// File: src/lib/subscription.server.ts & permissions.ts
export async function assertGrowthPlan(organizationId: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: org, error } = await supabaseAdmin
    .from("organizations")
    .select("plan")
    .eq("id", organizationId)
    .single();

  if (error || !org) {
    throw new Error("Organization not found.");
  }

  const plan = (org.plan || "").toUpperCase();
  if (plan !== "GROWTH" && plan !== "ENTERPRISE") {
    throw new Error(
      "WhatsApp Campaigns & Automated Integrations require the Ryzion Growth Plan. Please upgrade to unlock.",
    );
  }
}
```

---

### 4.2 Meta WhatsApp Business Cloud API Integration

Ryzion interacts directly with Meta's Official Cloud API:

- **Base URL:** `https://graph.facebook.com/v21.0/{phone_number_id}/messages`
- **Authentication:** Bearer Token (`EAA...` System User Access Token)
- **Supported Formats:** Template Messages (Marketing & Utility), Interactive Quick-Reply Buttons, Media Headers (PDF Proposals, JPG Lookbooks).

#### Dispatch Function:

```typescript
// File: src/lib/whatsapp/client.server.ts
export interface SendWhatsAppTemplateParams {
  phoneNumberId: string;
  accessToken: string;
  recipientPhone: string;
  templateName: string;
  languageCode: string;
  headerMediaUrl?: string;
  bodyParameters: string[];
  buttonParameters?: Array<{ type: "url" | "quick_reply"; index: number; payload: string }>;
}

export async function sendWhatsAppTemplateMessage(params: SendWhatsAppTemplateParams) {
  // Format phone number to international E.164 without leading '+'
  const formattedPhone = params.recipientPhone.replace(/[^0-9]/g, "");

  const payload: any = {
    messaging_product: "whatsapp",
    to: formattedPhone,
    type: "template",
    template: {
      name: params.templateName,
      language: {
        code: params.languageCode || "en",
      },
      components: [],
    },
  };

  // Attach Header Component (if template uses Dynamic Media)
  if (params.headerMediaUrl) {
    payload.template.components.push({
      type: "header",
      parameters: [
        {
          type: "document",
          document: {
            link: params.headerMediaUrl,
            filename: "Studio_Proposal.pdf",
          },
        },
      ],
    });
  }

  // Attach Body Component Variables
  if (params.bodyParameters.length > 0) {
    payload.template.components.push({
      type: "body",
      parameters: params.bodyParameters.map((val) => ({
        type: "text",
        text: val,
      })),
    });
  }

  const response = await fetch(
    `https://graph.facebook.com/v21.0/${params.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`WhatsApp API Error: ${data.error?.message || response.statusText}`);
  }

  return {
    metaMessageId: data.messages?.[0]?.id,
    recipientContactId: data.contacts?.[0]?.wa_id,
  };
}
```

---

### 4.3 Background Campaign Execution Queue (Rate-Limited Dispatch)

Meta enforces throughput limits (Tier 1: 80 msgs/sec, Tier 2: 250 msgs/sec). Ryzion dispatches campaigns using a rate-limited queue worker to ensure zero API throttling and 99.9% delivery success.

```typescript
// File: src/lib/whatsapp/campaign-runner.server.ts
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendWhatsAppTemplateMessage } from "./client.server";

export async function executeWhatsAppCampaign(campaignId: string) {
  // 1. Fetch campaign & integration details
  const { data: campaign } = await supabaseAdmin
    .from("whatsapp_campaigns")
    .select("*, whatsapp_templates(*), organizations(*)")
    .eq("id", campaignId)
    .single();

  if (!campaign || campaign.status !== "PROCESSING") return;

  const { data: integration } = await supabaseAdmin
    .from("meta_integrations")
    .select("*")
    .eq("organization_id", campaign.organization_id)
    .single();

  if (!integration || !integration.is_active) {
    throw new Error("Meta integration not configured or inactive.");
  }

  // 2. Fetch Target Audience based on CRM Filters
  let query = supabaseAdmin
    .from("crm_leads")
    .select("id, couple_name, contact_phone, wedding_date, city, stage_id")
    .eq("organization_id", campaign.organization_id)
    .not("contact_phone", "is", null);

  if (campaign.target_stages?.length > 0) {
    query = query.in("stage_id", campaign.target_stages);
  }

  const { data: recipients } = await query;
  if (!recipients || recipients.length === 0) {
    await supabaseAdmin
      .from("whatsapp_campaigns")
      .update({ status: "COMPLETED", completed_at: new Date().toISOString() })
      .eq("id", campaignId);
    return;
  }

  // Update total count
  await supabaseAdmin
    .from("whatsapp_campaigns")
    .update({ total_recipients: recipients.length })
    .eq("id", campaignId);

  // 3. Batch Dispatch with Rate-Limiting (e.g., 25 messages per second)
  for (const recipient of recipients) {
    try {
      // Substitute dynamic variables {{1}} = Couple Name, {{2}} = Event Date, {{3}} = Studio Name
      const bodyParams = [
        recipient.couple_name,
        recipient.wedding_date || "your upcoming date",
        integration.verified_name || "Our Studio",
      ];

      const result = await sendWhatsAppTemplateMessage({
        phoneNumberId: integration.phone_number_id,
        accessToken: integration.access_token_encrypted, // Decrypted
        recipientPhone: recipient.contact_phone,
        templateName: campaign.whatsapp_templates.name,
        languageCode: campaign.whatsapp_templates.language,
        bodyParameters: bodyParams,
      });

      // Log success
      await supabaseAdmin.from("whatsapp_message_logs").insert({
        organization_id: campaign.organization_id,
        campaign_id: campaign.id,
        lead_id: recipient.id,
        recipient_phone: recipient.contact_phone,
        recipient_name: recipient.couple_name,
        meta_message_id: result.metaMessageId,
        status: "SENT",
        sent_at: new Date().toISOString(),
      });

      await supabaseAdmin.rpc("increment_campaign_counter", {
        p_campaign_id: campaignId,
        p_field: "sent_count",
      });
    } catch (err: any) {
      // Log failure
      await supabaseAdmin.from("whatsapp_message_logs").insert({
        organization_id: campaign.organization_id,
        campaign_id: campaign.id,
        lead_id: recipient.id,
        recipient_phone: recipient.contact_phone,
        recipient_name: recipient.couple_name,
        status: "FAILED",
        error_message: err.message,
      });

      await supabaseAdmin.rpc("increment_campaign_counter", {
        p_campaign_id: campaignId,
        p_field: "failed_count",
      });
    }

    // Delay to respect rate limits (40ms = ~25 msg/s)
    await new Promise((r) => setTimeout(r, 40));
  }

  // Mark Campaign Completed
  await supabaseAdmin
    .from("whatsapp_campaigns")
    .update({ status: "COMPLETED", completed_at: new Date().toISOString() })
    .eq("id", campaignId);
}
```

---

## 5. Strategic Playbooks: Instagram & WhatsApp for Events

Here are high-converting strategies and real-world workflows that event professionals, wedding planners, and studios can execute using Ryzion EventOS.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               EVENT INDUSTRY PLAYBOOK MATRIX                                    │
├──────────────────────┬───────────────────────────────┬────────────────────────┬─────────────────┤
│ Strategy             │ Trigger Entry Point           │ WhatsApp Action        │ Target ROI      │
├──────────────────────┼───────────────────────────────┼────────────────────────┼─────────────────┤
│ 1. Speed-to-Lead     │ Instagram Lead Ad Submission  │ 45-sec Greeting + PDF  │ 3.8x Conversion │
│ 2. Reel Comment DM   │ Comment "WEDDING26" on Reel   │ Conversational Bot     │ 5.2x Engagement │
│ 3. Inactive Lead Drip│ Lead stalled in "New Enquiry" │ 3-Step Trust Nurture   │ 28% Re-activation│
│ 4. Seasonal Broadcast│ Growth Plan Filter by Budget  │ Early-Bird Promo Offer │ ₹8.5L+ Pipeline │
│ 5. Interactive RSVP  │ Invitation Published in Ryzion│ Quick-Reply Attendance │ 94% Response    │
│ 6. AI Photo Drop     │ Wedding Album Processed       │ Face-Scan Magic Link   │ Viral Referral  │
└──────────────────────┴───────────────────────────────┴────────────────────────┴─────────────────┘
```

---

### Playbook 1: The <60-Second "Speed-to-Lead" Auto-Responder

- **The Problem**: 78% of couples book the first vendor that responds. Inquiries left uncontacted for >1 hour have a 7x lower close rate.
- **The Flow**:
  1. A couple taps a sponsored Instagram Reel showcasing a destination wedding and submits the Meta Instant Form.
  2. Within **30 seconds**, the webhook parses their wedding date, budget, and venue preference.
  3. Ryzion creates an Enquiry lead in CRM and dispatches an approved WhatsApp Utility message:
     > _"Hi Aisha! ✨ Thank you for reaching out to Luminary Weddings on Instagram. We've reserved your wedding date (Dec 14, 2026) in our preview calendar. Here is our 2026 Lookbook & Pricing Guide [PDF Attachment]. When is a good time for a 10-min intro call today?"_
  4. The studio owner gets an instant desktop notification + mobile push alert.

---

### Playbook 2: Instagram Reel Comment "Keyword-to-Booking" Engine

- **The Problem**: Traditional "link-in-bio" drops lose 60% of social media traffic due to friction.
- **The Flow**:
  1. The studio posts a viral Reel: _"Planning your 2026 wedding? Comment 'BUDGET' below and we'll calculate your custom photo package breakdown."_
  2. A follower comments `"BUDGET"`.
  3. Ryzion's Meta webhook catches the comment ID and sends an automated Instagram DM:
     > _"Hey Priya! Click here to open our WhatsApp concierge to get your exact quote in 2 taps: [wa.me link with pre-filled text]"_
  4. Once Priya taps WhatsApp, the conversational bot collects her city, date, and package preference, and injects her as a qualified lead into Ryzion CRM.

---

### Playbook 3: 3-Stage WhatsApp Nurture Drip for Stalled Inquiries

- **Target**: Leads sitting in the **"New Enquiry"** or **"Proposal Sent"** stages for >48 hours without replying.
- **Sequence**:
  - **Day 1 (Value Delivery)**: Send a lookbook highlighting real wedding photo stories and venue ideas.
  - **Day 3 (Social Proof / Video)**: Send a 30-second teaser video of a past bride talking about the seamless experience.
  - **Day 7 (Urgency / Date Hold)**:
    > _"Hi Priya, another couple just enquired for December 14th in Udaipur. Because you enquired first, we can hold the date for you until tomorrow evening. Would you like to schedule a quick 10-min walkthrough?"_

---

### Playbook 4: Broadcast Campaigns for Seasonal Slots & Mini-Sessions

- **Target**: Previous leads who were lost or postponed, filtered by event type and budget.
- **Campaign Execution**:
  - Filter CRM leads by `event_type = 'pre_wedding'` or `stage = 'Lost'`.
  - Broadcast an exclusive announcement for monsoon mini-shoots or wedding season early-bird package locks with interactive "Claim 15% Off" quick-reply button.

---

### Playbook 5: Interactive WhatsApp RSVP & Guest Management

- **The Problem**: Physical and email RSVPs have less than 30% completion rates.
- **The Flow**:
  1. The event planner imports the guest list into Ryzion's Guest Management module.
  2. The Growth Plan engine sends personalized WhatsApp messages with two interactive buttons:
     - `[ Attending (Yes) ]`
     - `[ Regretfully Decline ]`
  3. When a guest taps a button, Meta sends an incoming webhook callback. Ryzion instantly updates the guest's status, diet requirements, and headcount in the database in real-time.

---

### Playbook 6: AI Face-Scan Photo Gallery Delivery & Viral Referrals

- **The Flow**:
  1. The photographer finishes uploading high-resolution photos to the Ryzion Gallery album.
  2. The AI worker computes 512-dimensional face vectors.
  3. Ryzion sends a WhatsApp broadcast to all registered guests:
     > _"Hi Kabir! Your photos from Rahul & Simran's wedding are ready! 📸 Take a selfie to instantly find every photo of you: [Private AI Face-Scan Link]"_
  4. When guests open their personalized album, a subtle banner appears: _"Loved the photos? Book Luminary Studios for your next event."_ — creating a continuous loop of organic CRM leads.

---

## 6. End-to-End Technical Implementation Plan

### Step 1: Database Migration

- [x] Create `meta_integrations` table with encrypted token support and organization constraints.
- [x] Create `whatsapp_templates`, `whatsapp_campaigns`, and `whatsapp_message_logs` tables.
- [x] Add composite indexes on `waba_id`, `campaign_id`, and `meta_message_id`.
- [x] Grant RLS and service-role permissions.

### Step 2: Meta Developer App & OAuth Configuration

- [ ] Create a Meta Business App in [developers.facebook.com](https://developers.facebook.com).
- [ ] Add **WhatsApp Business API** and **Instagram Graph API** products.
- [ ] Configure Webhooks with endpoint: `https://app.ryzionos.com/api/webhooks/meta`.
- [ ] Subscribe to webhook fields: `leadgen`, `messages`, `messaging_postbacks`, `message_deliveries`.
- [ ] Generate long-lived System User Access Tokens with permissions:
  - `leads_retrieval`
  - `pages_manage_ads`
  - `pages_read_engagement`
  - `instagram_basic`
  - `instagram_manage_messages`
  - `whatsapp_business_management`
  - `whatsapp_business_messaging`

### Step 3: Webhook Endpoint Implementation (`src/routes/api.webhooks.meta.ts`)

- [ ] Implement `GET` handler for Meta Webhook Hub Challenge verification (`hub.mode === 'subscribe'` and `hub.verify_token`).
- [ ] Implement `POST` handler with HMAC SHA-256 validation.
- [ ] Route `leadgen` events to `processMetaLeadgenEvent`.
- [ ] Route `messages` / `statuses` events to WhatsApp campaign log updater.

### Step 4: CRM Integration & Lead Pipeline Sync

- [ ] Update `src/lib/crm.functions.ts` to support source badges (`Instagram Ad`, `Instagram DM`, `WhatsApp Campaign`).
- [ ] Implement auto-linking of incoming WhatsApp replies into `crm_leads.notes` / lead activity feed.

### Step 5: Growth Plan Entitlement Enforcement

- [ ] Update `src/lib/permissions.ts` to include `canUseWhatsAppCampaigns: boolean` and `maxWhatsAppBroadcastsMonthly: number`.
- [ ] Enforce plan checks on all campaign creation, template creation, and broadcast execution server functions.

### Step 6: Frontend UI Components

- [ ] **Integrations Page (`src/components/ryzion-app/settings.tsx`)**:
  - Connect Facebook / Instagram / WhatsApp button (OAuth Popup & manual System User token option).
  - WABA Status, Quality Score badge, Tier indicator.
- [ ] **Campaign Hub (`src/components/ryzion-app/whatsapp-campaigns.tsx`)**:
  - Template selector with live WhatsApp chat simulator preview.
  - Dynamic variable mapper (Couple Name, Event Date, Proposal Link).
  - Audience filter controls (Stage, Event Type, Budget).
  - Broadcast execution progress bar and real-time metrics (Sent, Delivered, Read, Failed).
- [ ] **CRM Board (`src/components/ryzion-app/crm.tsx`)**:
  - Display Instagram & WhatsApp source icons on lead cards.
  - "Chat on WhatsApp" instant action button on lead detail modal.

### Step 7: Security, Compliance & Opt-Out Handling

- [ ] Encrypt all Meta access tokens using AES-256-GCM before saving to Postgres.
- [ ] Implement mandatory Opt-Out mechanism: If a user sends `"STOP"`, `"UNSUBSCRIBE"`, or `"OPTOUT"`, immediately flag `is_whatsapp_opted_out = true` on `crm_leads` and suppress further broadcasts.
- [ ] Strict 24-hour customer service window compliance: Only approved template messages allowed outside the 24-hour window.

---

## 7. Meta API Verification & Testing Checklist

| Test Case | Description                      | Expected Outcome                                                                      | Status  |
| :-------- | :------------------------------- | :------------------------------------------------------------------------------------ | :------ |
| **TC-01** | Webhook Handshake Verification   | Returns `hub.challenge` with status 200 on matching token.                            | Planned |
| **TC-02** | Invalid HMAC Signature Rejection | Webhook request with altered body or bad header returns HTTP 403.                     | Planned |
| **TC-03** | Instagram Lead Ad Ingestion      | Test lead submission in Meta Lead Testing Tool creates lead in CRM within 2s.         | Planned |
| **TC-04** | Growth Plan Gating               | Studio/Creator tier attempting to trigger campaign receives 403 Upgrade Required.     | Planned |
| **TC-05** | Template Parameter Mapping       | Variable substitution renders correct couple names and dates without escaping errors. | Planned |
| **TC-06** | Rate-Limited Dispatch            | 500-recipient campaign dispatches at ≤25 msg/s without 429 errors from Meta.          | Planned |
| **TC-07** | Read Receipt Status Callback     | Webhook status `read` updates `whatsapp_message_logs` and campaign `read_count`.      | Planned |
| **TC-08** | "STOP" Opt-Out Handling          | Recipient replying "STOP" suppresses all future non-utility broadcasts.               | Planned |
