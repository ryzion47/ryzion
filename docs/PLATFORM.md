# Platform Management Architecture

## Overview

The Platform module manages feature flags, module registries, subscription plan defaults, role definitions, and environment runtime configurations.

## Module Registry Integration

- Navigation links are never hardcoded in sidebars.
- Modules are registered in `src/components/ryzion-app/modules.tsx`.
- Support status values:
  - `Visible`: Rendered and active.
  - `Hidden`: Removed from runtime navigation.
  - `Disabled`: Rendered with disabled state.
  - `Read Only`: Interactivity blocked.
  - `Upgrade Required`: Prompts subscription upgrade.
  - `Coming Soon`: Displays preview badge.
