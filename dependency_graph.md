# Ryzion — Platform Dependency Graph
**Role:** Chief Software Architect  
**Architecture:** TanStack Start + Supabase PostgreSQL + B2 Storage + Razorpay

This document diagrams the dependency paths and connections across the Ryzion SaaS platform.

---

## 1. Global Component & Framework Architecture

The framework relies on React 19 and the TanStack stack. Front-end routing, database query states, and backend RPC endpoints are unified.

```mermaid
graph TD
    subgraph Client ["Client Framework Layers"]
        React["React (v19)"]
        TS_Router["@tanstack/react-router"]
        TS_Query["@tanstack/react-query"]
        Tailwind["Tailwind CSS (v4)"]
    end

    subgraph Router ["TanStack File Routing Flow"]
        Root["__root.tsx (Shell Layout)"]
        Public_Index["index.tsx (Home)"]
        Pricing["pricing.tsx (Pricing & Calculator)"]
        Auth_Pages["login.tsx / signup.tsx / reset-password.tsx"]
        App_Group["app.index.tsx (Dashboard Shell)"]
        Invites_Group["invitations.tsx (Invitation layouts)"]
        Catch_All["$public_slug.tsx (Guest Sites)"]
    end

    subgraph Components ["React UI Components Hierarchy"]
        Shell["shell.tsx (App Shell Sidebar)"]
        Modules["modules.tsx (Module Registry Context)"]
        CRM["crm.tsx (Kanban Board)"]
        Builder["builder.tsx (Website Builder workspace)"]
        Storage_UI["storage.tsx (File Explorer)"]
        Admin_UI["admin.tsx (Platform Control Panel)"]
    end

    React --> TS_Router
    React --> TS_Query
    TS_Router --> Root
    Root --> Public_Index
    Root --> Pricing
    Root --> Auth_Pages
    Root --> App_Group
    Root --> Invites_Group
    Root --> Catch_All
    
    App_Group --> Shell
    Shell --> Modules
    Modules --> CRM
    Modules --> Builder
    Modules --> Storage_UI
    Modules --> Admin_UI
```

---

## 2. API & Server Functions Dependency Map

Client-side user actions invoke backend Server Functions (`createServerFn`). These validate inputs using Zod, run rate-limiting checks, and execute database writes.

```mermaid
graph TD
    subgraph Client_Invoker ["Client Calling Page"]
        UI_CRM["crm.tsx (CRM Leads UI)"]
        UI_Storage["storage.tsx (Uploads UI)"]
        UI_Admin["admin.tsx (Admin UI)"]
        UI_AI["ai.tsx (Copilot UI)"]
    end

    subgraph Server_Functions ["Server Functions (RPC API Layer)"]
        SF_CRM["crm.functions.ts"]
        SF_Storage["storage.functions.ts"]
        SF_Admin["platform-admin.functions.ts"]
        SF_AI["ai.functions.ts"]
    end

    subgraph Security_Gate ["Auth & Verification Middleware"]
        Auth_Middleware["requireSupabaseAuth (Middleware)"]
        Rate_Limiter["rate-limit.server.ts (Postgres Limiter)"]
        Permissions["permissions.ts (Plan capability resolver)"]
    end

    subgraph DB_Clients ["Supabase Client Wrappers"]
        Supa_Client["client.ts (Browser SDK)"]
        Supa_Admin["client.server.ts (Service Role Bypass)"]
    end

    UI_CRM --> SF_CRM
    UI_Storage --> SF_Storage
    UI_Admin --> SF_Admin
    UI_AI --> SF_AI

    SF_CRM --> Auth_Middleware
    SF_Storage --> Auth_Middleware
    SF_Admin --> Auth_Middleware
    SF_AI --> Auth_Middleware

    Auth_Middleware --> Rate_Limiter
    SF_Storage --> Permissions
    SF_CRM --> Permissions
    
    Auth_Middleware --> Supa_Client
    Supa_Admin --> SF_Admin
    Supa_Admin --> SF_Storage
```

---

## 3. Database & Tenancy Schema Graph

Database tables are scoped by `organization_id` to enforce data isolation, controlled by security functions and triggers.

```mermaid
graph TD
    subgraph Profiles_and_Tenants ["Tenancy Bounds"]
        Users["auth.users (Supabase Core)"]
        Profiles["public.profiles (Tenancy ID, Plan)"]
        Orgs["public.organizations (Workspace boundary)"]
        Members["public.organization_members (Org roles)"]
    end

    subgraph RLS_Helpers ["RLS Security Definer Functions"]
        Curr_Org["current_org()"]
        Is_Member["is_org_member()"]
        Has_Role["org_has_role()"]
    end

    subgraph Business_Tables ["Tenant Isolation Tables"]
        Leads["crm_leads (Leads)"]
        Invoices["invoices (Bills)"]
        Assets["storage_assets (Files)"]
        Sites["builder_sites (Guest websites)"]
    end

    Users --> Profiles
    Profiles --> Orgs
    Orgs --> Members
    Users --> Members

    Profiles --> Curr_Org
    Members --> Is_Member
    Members --> Has_Role

    Curr_Org -.-> Leads
    Curr_Org -.-> Invoices
    Curr_Org -.-> Assets
    Curr_Org -.-> Sites
    
    Is_Member -.-> Leads
    Is_Member -.-> Invoices
```

---

## 4. Storage & Processing Subsystem

The storage layer isolates files by directory key prefixes and manages files through automated transition rules.

```mermaid
graph TD
    subgraph Features ["Feature Callers"]
        Upload_Trigger["requestUploadUrl (RPC)"]
        Finalize_Trigger["finalizeUpload (RPC)"]
    end

    subgraph Storage_Core ["Storage Provider Layer"]
        Storage_Service["storage.service.ts (Factory)"]
        B2_Provider["backblaze.provider.ts (B2 S3 Client)"]
        AWS4["aws4fetch (SigV4 authentication)"]
    end

    subgraph DB_Quota ["Quotas & Pipelines"]
        Quota_Check["storage_usage_by_org (View)"]
        Pipeline_Queue["storage_pipeline_jobs (Postgres Queue)"]
        Asset_Registry["storage_assets (Table)"]
    end

    Upload_Trigger --> Quota_Check
    Upload_Trigger --> Storage_Service
    Storage_Service --> B2_Provider
    B2_Provider --> AWS4
    
    Upload_Trigger --> Asset_Registry
    Finalize_Trigger --> Pipeline_Queue
```

---

## 5. Billing & Pricing Architecture

Billing combines code-level checks with dynamic data updates to calculate subscriptions and verify transactions.

```mermaid
graph TD
    subgraph Pricing_UI ["Billing Components"]
        Page_Pricing["PricingPage.tsx (Plans display)"]
        Checkout["requestInvoicePayment (RPC)"]
    end

    subgraph Rules_Engine ["Billing Rules Engine"]
        Promotion_ts["promotion.ts (Campaign discounts)"]
        Pricing_config["pricing.config.ts (Static plans fallbacks)"]
        DB_Plans["plans (Table - dynamic metrics)"]
        DB_Offers["pricing_offers (Table - campaign parameters)"]
    end

    subgraph Payment_Gateway ["Razorpay Payment Integration"]
        Webhooks["webhooks.razorpay.ts (Webhook endpoint)"]
        HMAC["crypto.createHmac (SHA-256 validator)"]
        DB_Ledger["payments & invoices (Update status)"]
    end

    Page_Pricing --> Pricing_config
    Page_Pricing --> Promotion_ts
    Promotion_ts --> Pricing_config
    
    Page_Pricing --> DB_Plans
    Promotion_ts --> DB_Offers

    Checkout --> Webhooks
    Webhooks --> HMAC
    Webhooks --> DB_Ledger
```

---

## 6. AI Gateway Structure

```mermaid
graph TD
    subgraph Interface ["AI Features"]
        Copilot["chatWithCopilot (RPC)"]
        Builder_Copy["generateAiCopy (RPC)"]
    end

    subgraph Gateway ["AI Provider Gateway"]
        AI_SDK["ai (Vercel AI SDK Core)"]
        OpenRouter_Adapter["ai-gateway.server.ts (createAiProvider)"]
        OpenRouter["openrouter.ai (Model mappings)"]
    end

    subgraph Limits ["Access Safeguards"]
        Rate_Limits["rate_limits (PG Token Bucket)"]
        Logs["security_events (Logging tables)"]
    end

    Copilot --> Rate_Limits
    Copilot --> OpenRouter_Adapter
    Builder_Copy --> OpenRouter_Adapter
    OpenRouter_Adapter --> AI_SDK
    AI_SDK --> OpenRouter
    Rate_Limits --> Logs
```
