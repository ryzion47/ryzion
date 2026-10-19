import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
// Server-only. In a production build the `import.meta.env.SSR` guard below is a compile-time
// constant, so this import and its `node:async_hooks` dependency are tree-shaken out of the client
// bundle. Dev does not tree-shake, so this module IS loaded on the client there — csp.server keeps
// its `node:async_hooks` access lazy so that client load stays inert (see the note in that file).
import { getRequestNonce } from "./lib/csp.server";

export const getRouter = () => {
  const queryClient = new QueryClient();
  // The /invitations layout loads the account, then mounts a page that asks for
  // the same key. With the default staleTime of 0 that mount refetched it — a
  // second full server-function round-trip for data that is milliseconds old.
  // Mutations invalidate these keys explicitly, so a short staleTime is safe.
  queryClient.setQueryDefaults(["invitation-account"], { staleTime: 30_000 });

  // Per-request CSP nonce (set by the request middleware in start.ts). Applied by the router to
  // every inline script it renders so the strict CSP can drop 'unsafe-inline'. Undefined on the
  // client, where it is irrelevant.
  const nonce = import.meta.env.SSR ? getRequestNonce() : undefined;

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    ...(nonce ? { ssr: { nonce } } : {}),
  });

  return router;
};
