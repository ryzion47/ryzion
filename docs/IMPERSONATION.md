# Impersonation Feature Architecture

## Overview

Impersonation is a production feature available across Development, Testing, and Production environments. It allows Platform Administrators to view and interact with the application exactly as a target user while strictly auditing the session.

## Workflow

1. Navigate to **Platform Administration** -> **Customers**.
2. Select target user -> Click **Impersonate**.
3. Confirmation Dialog opens requiring a **Reason** for audit compliance.
4. `adminStartImpersonation` validates superadmin authority, checks that nested impersonation is not active, sets impersonation token state, and logs `impersonation_started` in `audit_events` and `impersonation_logs`.
5. Application renders a persistent **Yellow Top Banner**:
   `Currently Impersonating user@email.com` + `Exit Impersonation` button.
6. Clicking **Exit Impersonation** invokes `adminExitImpersonation`, clears local impersonation tokens, logs `impersonation_ended`, and redirects admin back to `/app/admin`.

## Security Rules

- **Nested Impersonation Prohibited**: If an active impersonation session exists, attempting to start another impersonation returns an error.
- **Mandatory Reason**: Impersonation cannot be initiated without a reason string.
- **Full Application Scope**: The UI and workspace behave authentically as the target user.
