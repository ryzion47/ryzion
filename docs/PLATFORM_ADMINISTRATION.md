# Platform Administration Architecture

## Overview

The Platform Administration Console serves as the operating system for operating the Ryzion Event OS SaaS platform. It replaces legacy super admin dashboards with a production-grade control panel that enforces production service workflows for every administrative action.

## Core Principles

1. **No Direct Database Updates**: Direct SQL or database editing is prohibited. All state transitions execute through production service abstractions.
2. **Mandatory Audit Trail**: Every action generates an immutable audit log entry in `audit_events`.
3. **Multi-Tenant Control**: Operations support tenant isolation while enabling platform-wide administration.
4. **Environment-Driven Controls**: Environment configuration governs feature availability and visual top banners (Dev: Red, Testing: Orange, Production: None).

## Primary Navigation Sections

1. **Dashboard**: Live system health, MRR, active users, storage utilization, and recent event stream.
2. **Customers**: Complete customer management, 11-tab customer drawer, actions bar, and impersonation triggers.
3. **Commerce**: Subscription management (FREE, STARTER, PROFESSIONAL, BUSINESS, ENTERPRISE) and manual purchase grants (add-ons).
4. **Platform**: Feature flag management, module registry status, and role/permission enforcement.
5. **Operations**: Queue status, background workers, PostgreSQL health, and automated backup monitoring.
6. **Security**: Immutable audit event logs, session revocation, blocked accounts, and impersonation audit trails.
7. **Reports**: Revenue metrics, subscription growth, storage growth, and feature adoption reports.
8. **Settings**: Platform configuration, payment gateway keys, storage providers, and auth providers status.
