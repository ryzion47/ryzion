# Operations Architecture

## Overview

Operations provides real-time monitoring and administrative oversight of background job queues, storage infrastructure, backups, system health, database connections, and transactional email workers.

## Monitored Systems

- **Queues & Jobs**: Background worker thread status, active job processing, failed job retry triggers.
- **Storage Infrastructure**: Backblaze B2 bucket utilization, Supabase Storage quota usage.
- **Backups & Disaster Recovery**: Daily automated database snapshot logs and restore validation.
- **Database Engine**: PostgreSQL connection pool health, query latency metrics.
- **Background Workers**: Transactional email (SMTP) and SMS gateway dispatch success rates.
