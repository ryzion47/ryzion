import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { WEBSITE_TEMPLATES, type WebsiteTemplateDef } from "@/lib/builder-types";
import { listCustomTemplates } from "@/lib/invitation-templates.functions";

/**
 * The invitation template catalogue: built-in templates plus published ones from the Control
 * Center. `ready` is false until the custom list has loaded (or failed) — code that resolves a
 * template by id on load should wait for it, or an imported template would look unknown.
 */
export function useTemplateCatalog(): {
  templates: WebsiteTemplateDef[];
  ready: boolean;
  find: (id: string | null | undefined) => WebsiteTemplateDef | undefined;
} {
  const { data, isLoading } = useQuery({
    queryKey: ["invitation-template-catalog"],
    queryFn: () => listCustomTemplates() as Promise<WebsiteTemplateDef[]>,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  return React.useMemo(() => {
    const templates = [...WEBSITE_TEMPLATES, ...(data ?? [])];
    return {
      templates,
      ready: !isLoading,
      find: (id) => (id ? templates.find((t) => t.id === id) : undefined),
    };
  }, [data, isLoading]);
}
