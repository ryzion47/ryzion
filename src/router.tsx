import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
// Server-only. The `import.meta.env.SSR` guard below is a compile-time constant, so this and its
// `node:async_hooks` dependency are dead-code-eliminated from the client bundle.
import { getRequestNonce } from "./lib/csp.server";

export const getRouter = () => {
  const queryClient = new QueryClient();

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
