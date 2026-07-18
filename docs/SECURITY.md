# Security Best Practices

Ryzion Event OS implements industry-standard defenses to secure studio data and client portals.

## Implemented Measures

1. **Brute-Force & Rate Limiting**:
   - Integrated atomic rate limiter on critical auth routes (login, forgot, reset, signup) utilizing the `rl_hit` RPC database tracker.
   - Restricts repeated failed sign-ins from single IP and email addresses.

2. **Row-Level Security (RLS)**:
   - Enabled on all tables: `profiles`, `user_roles`, `user_sessions`, `org_invitations`, `audit_events`, and `trusted_devices`.
   - Partitioned by `current_org()` to guarantee multi-tenant data isolation.

3. **Input Validation**:
   - Enforced type-safe validation schema on all server functions using Zod.

4. **CSRF & XSS Protection**:
   - Authorization headers use standard JWT Bearer tokens attached dynamically to RPC actions via TanStack Start middleware.
   - Client access tokens are kept short-lived with automated rotation.
