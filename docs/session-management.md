# Session Management & Multi-Device Control

Ryzion enforces strict multi-device tracking and allows users to monitor and revoke active sessions remotely.

## Architecture

- **`user_sessions` Table**: Tracks active logins using details extracted from the browser User-Agent and request headers.
- **Revocation**: The server-side authentication middleware validates each incoming API call against this table. If a session is flagged as `revoked = true`, the middleware rejects the request with a `401 Unauthorized` error, causing the client to terminate local session storage.

## Device Details Captured

- **Device Category**: Desktop, Phone, Tablet
- **OS & Browser**: E.g., Chrome on macOS, Safari on iOS
- **Network Profile**: Client IP address and geographic location derived from Vercel edge country/city headers.
- **Activity tracking**: Updates the `last_activity` timestamp on every server interaction.
