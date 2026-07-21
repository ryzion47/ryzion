# Template Marketplace — Ryzion

## Overview

The Template Marketplace (`/invitations/templates`) provides a premium catalog of curated wedding invitation designs for B2C clients.

## Template Metadata

Each template in the marketplace is defined with the following details:

- **Name**: The display name of the template theme.
- **Category**: The design aesthetic classification (e.g., Luxury/Vintage, Minimalist/Traditional, Romance/Modern).
- **Tier**: Access plans (`STANDARD` vs `PREMIUM`). Premium templates are indicated with a distinct visual badge.
- **Description**: Detailed copy describing the visual elements of the layout.

## Actions

### 1. Preview Template

- Triggers a transition to the Website Builder in **Preview Mode** with the selected design:
  ```
  /invitations/builder?previewTemplate={id}
  ```
- This boots the builder read-only, allowing users to scroll and interact with the design before committing.

### 2. Use Template

- Calls the server action `selectInvitationTemplate({ templateId })` to update the active theme in the database.
- Invalidates the React Query cache, refetches the client account, and redirects to the Website Builder in **Edit Mode**.
