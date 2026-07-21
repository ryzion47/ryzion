# Dynamic Module Access Engine Architecture

## Overview

The Dynamic Module Access Engine manages access control and navigation rendering for Ryzion Event OS. Sidebar modules are never hardcoded; every module permission resolves dynamically following a 6-level resolution hierarchy.

## Permission Resolution Hierarchy

Permissions cascade dynamically in the following order:

```
Platform Default
       ↓
Subscription Plan
       ↓
Studio Override
       ↓
Role Override
       ↓
User Override
       ↓
Manual Module Visibility Override (Highest Priority)
```

Each level overrides the previous one. The final resolved permission state determines what the user can access and what renders in the UI.

## Supported Module States

Every module resolves to one of 8 states:

- **Visible**: Full access enabled. Rendered in sidebar and allowed on backend.
- **Hidden**: Removed from UI and sidebar navigation. Access denied on backend.
- **Disabled**: Rendered with disabled UI state. Interactivity blocked.
- **Read Only**: Read operations allowed; mutation endpoints blocked.
- **Upgrade Required**: Renders upgrade prompt modal.
- **Coming Soon**: Renders preview badge.
- **Beta**: Feature flagged preview access.
- **Internal**: Platform Administration internal module.

## Server-Side Security Enforcement

Security strictly avoids relying on hiding UI components.

- Server functions and route guards invoke `assertModuleAccess(userId, moduleCode)`.
- If a user attempts to access a module resolved as `Hidden`, `Disabled`, or restricted by manual overrides, the server function or route handler throws a `403 Forbidden` error.

## Manual Module Visibility Overrides

1. Platform Administration -> Customers -> Select User -> **Modules** tab.
2. Renders checkbox list for every registered module.
3. Checking a module sets its state to `Visible`; unchecking sets it to `Hidden`.
4. **Manual Override Always Wins**: Manual overrides take precedence over user, role, studio, and subscription plan defaults.
5. **Event-Driven Real-time Refresh**: Updates dispatch a `ryzion:modules_updated` event, refreshing the user's sidebar instantly without requiring a page refresh.

## Audit Trail & Notifications

- Every module state change records a `module_audit_events` row logging: Admin ID, Target ID, Module Code, Old State, New State, Reason, IP Address, and User Agent.
- Module grants or revocations trigger automated `notifications` to the affected target user.
