# Website Builder — Ryzion

## Dual Modes

The Website Builder operates in two distinct states determined by the URL query parameter `?previewTemplate={id}`:

### 1. Preview Mode (Read-Only)

- **Trigger**: Activated when `previewTemplate` is set.
- **Interface**:
  - **Top Toolbar**: Renders `Back to Templates` (returns to marketplace, leaving current draft configuration untouched) and `Use This Template` (commits selection and redirects to edit mode) actions.
  - **Viewport Switcher**: Toggles canvas width between **Mobile** (`375px`), **Tablet** (`768px`), and **Desktop** (`w-full`) sizes.
  - **Canvas**: Displays the fully rendered invitation using `WeddingRenderer` with scroll bars.
  - **Editing**: Disabled. All side editors, identity settings, and auto-saves are hidden.

### 2. Edit Mode (Full Editor)

- **Trigger**: Standard route access `/invitations/builder` without `previewTemplate`.
- **Interface**:
  - **Website Identity**: Allows editing the public URL slug and website name.
  - **Sidebar Editors**: Inputs for love story, venue address, and date coordinates.
  - **Live Mockup**: Real-time mobile phone frame displaying updates instantly as you type.
  - **Autosave**: Enabled.

## Debounced Autosave

To prevent excessive server requests while typing, a debounced handler updates the database `invitation_accounts` record 1000ms after the last keystroke. A status badge displays the sync state:

- **Saving...** (Amber)
- **Saved** (Emerald)
- **Autosave failed** (Red)
