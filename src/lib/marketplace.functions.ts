import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type Vendor = {
  id: string;
  owner_id: string;
  name: string;
  category: string;
  city: string | null;
  starting_price: number | null;
  price_unit: string | null;
  rating: number | null;
  jobs_completed: number;
  is_pro: boolean;
  is_verified: boolean;
  cover_tint: string | null;
  description: string | null;
  tags: string[];
  status: string;
};

export type Quote = {
  id: string;
  vendor_id: string;
  requester_id: string;
  event_date: string | null;
  budget: number | null;
  message: string | null;
  status: string;
  created_at: string;
};

export const listVendors = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { category?: string; search?: string; onlyPro?: boolean } | undefined) => d ?? {},
  )
  .handler(async ({ data, context }) => {
    let q = context.supabase.from("marketplace_vendors").select("*").eq("status", "active");
    if (data.category) q = q.eq("category", data.category);
    if (data.onlyPro) q = q.eq("is_pro", true);
    if (data.search) q = q.ilike("name", `%${data.search}%`);
    const { data: rows, error } = await q
      .order("is_pro", { ascending: false })
      .order("rating", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (rows ?? []) as Vendor[];
  });

export const listCategories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("marketplace_vendors")
      .select("category")
      .eq("status", "active");
    if (error) throw new Error(error.message);
    const counts = new Map<string, number>();
    for (const r of data ?? []) counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
    return Array.from(counts.entries()).map(([category, count]) => ({ category, count }));
  });

export const requestQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: { vendor_id: string; event_date?: string; budget?: number; message?: string }) => d,
  )
  .handler(async ({ data, context }) => {
    const { data: inserted, error } = await context.supabase
      .from("vendor_quotes")
      .insert({
        vendor_id: data.vendor_id,
        requester_id: context.userId,
        event_date: data.event_date ?? null,
        budget: data.budget ?? null,
        message: data.message ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return inserted as Quote;
  });

export const upsertMyVendor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: Partial<Vendor> & { name: string; category: string }) => d)
  .handler(async ({ data, context }) => {
    const { data: existing } = await context.supabase
      .from("marketplace_vendors")
      .select("id")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (existing) {
      const { data: updated, error } = await context.supabase
        .from("marketplace_vendors")
        .update({
          name: data.name,
          category: data.category,
          city: data.city ?? null,
          starting_price: data.starting_price ?? null,
          description: data.description ?? null,
          cover_tint: data.cover_tint ?? null,
          tags: data.tags ?? [],
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return updated as Vendor;
    }
    const { data: inserted, error } = await context.supabase
      .from("marketplace_vendors")
      .insert({
        owner_id: context.userId,
        name: data.name,
        category: data.category,
        city: data.city ?? null,
        starting_price: data.starting_price ?? null,
        description: data.description ?? null,
        cover_tint: data.cover_tint ?? "from-[var(--op-brand)] to-purple-400",
        tags: data.tags ?? [],
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return inserted as Vendor;
  });

export const getMyVendor = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("marketplace_vendors")
      .select("*")
      .eq("owner_id", context.userId)
      .maybeSingle();
    return (data ?? null) as Vendor | null;
  });

export const listMyQuotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: mine } = await context.supabase
      .from("marketplace_vendors")
      .select("id")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!mine) return [] as Quote[];
    const { data, error } = await context.supabase
      .from("vendor_quotes")
      .select("*")
      .eq("vendor_id", mine.id)
      .order("created_at", { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (data ?? []) as Quote[];
  });

export const updateQuoteStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { quote_id: string; status: "pending" | "accepted" | "declined" }) => d)
  .handler(async ({ data, context }) => {
    const { data: mine } = await context.supabase
      .from("marketplace_vendors")
      .select("id")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!mine) throw new Error("No vendor profile");
    const { error } = await context.supabase
      .from("vendor_quotes")
      .update({ status: data.status })
      .eq("id", data.quote_id)
      .eq("vendor_id", mine.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
