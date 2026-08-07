# Authentication Architecture

Ryzion Event OS uses a production-grade identity and access management system built on top of Supabase Auth with custom database tracking layer for session security and B2B workspace isolation.

## Flow Diagram

```mermaid
sequenceDiagram
    participant Browser
    participant API as React Start API
    participant Middleware as Auth Middleware
    participant Supabase as Supabase Auth / DB

    Browser->>Supabase: Login / Signup / OTP request
    Supabase-->>Browser: Return JWT Session Token
    Browser->>API: Call Server Function (with Bearer Token)
    API->>Middleware: requireSupabaseAuth Middleware
    Middleware->>Supabase: Get claims and verify signature
    Middleware->>Supabase: Check user_sessions (Revocation validation)
    alt Session Revoked
        Middleware-->>Browser: 401 Unauthorized
    else Session Active
        Middleware-->>API: Grant Context
        API-->>Browser: Execute server handler
    end
```

## Features Supported

- **Email + Password**: Standard secure B2B authentication.
- **Google OAuth**: Integrated login and signup.
- **Phone OTP**: Passwordless SMS-based access code flow.
- **Email Verification**: Enforced signup confirmation block. `signUp()` returns a user but **no
  session** while this is on, so signup shows "Check your inbox" and any profile write that needs
  `auth.uid()` is skipped by design until the link is clicked.
- **Session Revocation**: Remote device sign out and active device monitoring.
- **Subscription gating**: `requireSupabaseAuth` also refuses every workspace call once a FREE
  trial has elapsed. `requireSupabaseAuthAllowExpired` is the narrow escape hatch for the routes
  needed to pay. See [RBAC_AND_PERMISSIONS.md](RBAC_AND_PERMISSIONS.md) and
  [PRICING.md](PRICING.md).

> The sequence diagram above predates the subscription gate. The trial check runs inside
> `requireSupabaseAuth`, after impersonation resolves and before the context is granted.
