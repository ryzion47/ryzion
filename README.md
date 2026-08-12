# Ryzion — Event Business Operating System

Ryzion is a premium, multi-tenant Event Business Operating System designed for wedding planners, photography studios, videographers, decorators, and creative agencies.

For full features, technical specifications, and setup instructions, please refer to the documentation:

- **Pricing & Billing**: [docs/PRICING.md](docs/PRICING.md)
- **Business Model**: [docs/BUSINESS_MODEL.md](docs/BUSINESS_MODEL.md)
- **Commerce Catalog**: [docs/COMMERCE.md](docs/COMMERCE.md)
- **System Architecture**: [ARCHITECTURE.md](ARCHITECTURE.md)
- **Project Status Audit**: [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md)
- **Authentication & Access**: [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md), [docs/RBAC_AND_PERMISSIONS.md](docs/RBAC_AND_PERMISSIONS.md)
- **Schema maintenance & environment rebuilds**: [supabase/maintenance/RUNBOOK.md](supabase/maintenance/RUNBOOK.md)
- **Changelog**: [docs/CHANGELOG.md](docs/CHANGELOG.md)
- **Contributing & quality gates**: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md)
- **Domain migration (ryzion.site → ryzionos.com)**: [docs/DOMAIN_MIGRATION.md](docs/DOMAIN_MIGRATION.md)
- **Everything else**: [docs/README.md](docs/README.md) — the full documentation index

## Tech Stack

- **Frontend**: React 19, TanStack Start & Router, Tailwind CSS v4, Motion (Framer Motion)
- **Backend & Database**: Supabase (PostgreSQL 15 + RLS + Auth + Storage), TanStack Server Functions
- **AI**: Gemini 2.5 Flash / OpenRouter AI Gateway
- **Payments**: Razorpay

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run development server:
   ```bash
   npm run dev
   ```
3. Run test suite:
   ```bash
   npx vitest run
   ```
