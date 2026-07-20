# Security & Audit Architecture

## Overview

Security management ensures complete transparency, access control enforcement, session revocation, and immutable audit trails for all administrative actions.

## Security Features

- **Immutable Audit Events**: Logged in `public.audit_events` (user_id, event_type, ip_address, details, created_at).
- **Impersonation Audit**: Detailed logs in `public.impersonation_logs` (impersonator_id, target_user_id, reason, started_at, ended_at).
- **Session Management**: Ability to view active sessions across devices and trigger immediate force logouts.
- **Account Protection**: Brute force lockouts, account suspension/reactivation, email & phone verification triggers.
