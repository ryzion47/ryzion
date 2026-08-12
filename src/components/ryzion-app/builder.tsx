import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Layout } from "./shell";
import {
  Undo2,
  Redo2,
  Save,
  Globe,
  Monitor,
  Tablet,
  Smartphone,
  Plus,
  Layers,
  Palette,
  Sparkles,
  Loader2,
  Check,
  FileText,
  History,
  Eye,
  X,
  ArrowLeft,
  ChevronUp,
  ChevronDown,
  Copy,
  Trash2,
  EyeOff,
  GripVertical,
} from "lucide-react";
import {
  listBuilderData,
  createSite,
  saveSite,
  listVersions,
  restoreVersion,
  publishSite,
  generateAiCopy,
} from "@/lib/builder.functions";
import {
  SECTION_CATALOG,
  SectionRenderer,
  DEFAULT_SITE,
  type Section,
  type SectionType,
} from "./builder-sections";

type Content = { sections: Section[] };
const tones = ["romantic", "modern", "minimal", "playful", "traditional"] as const;

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

export function BuilderPage() {
  const list = useServerFn(listBuilderData);
  const create = useServerFn(createSite);
  const save = useServerFn(saveSite);
  const listV = useServerFn(listVersions);
  const restore = useServerFn(restoreVersion);
  const publish = useServerFn(publishSite);
  const aiCopy = useServerFn(generateAiCopy);
  const qc = useQueryClient();

  const [device, setDevice] = useState<"d" | "t" | "m">("d");
  const [activeSiteId, setActiveSiteId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [rightTab, setRightTab] = useState<"content" | "style">("content");
  const [leftTab, setLeftTab] = useState<"add" | "layers" | "theme" | "media">("add");
  const [previewMode, setPreviewMode] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState(
    "Aarav & Sneha, Chennai, Dec 14 2026, Tamil + North Indian blend",
  );
  const [aiTone, setAiTone] = useState<(typeof tones)[number]>("romantic");

  const dataQ = useQuery({
    queryKey: ["builder"],
    queryFn: () => list({ data: undefined as never }),
  });
  const activeSite = useMemo(
    () => dataQ.data?.sites.find((s: any) => s.id === activeSiteId) ?? dataQ.data?.sites[0] ?? null,
    [dataQ.data, activeSiteId],
  );

  const [content, setContent] = useState<Content>({ sections: DEFAULT_SITE });
  const [title, setTitle] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDesc, setSeoDesc] = useState("");
  const historyRef = useRef<Content[]>([]);
  const futureRef = useRef<Content[]>([]);
  const skipHistory = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeSite) return;
    const existing = (activeSite.content as Content) ?? { sections: [] };
    const normalized: Content = {
      sections: (existing.sections ?? []).length
        ? existing.sections.map((s: any) => ({
            id: s.id ?? uid(),
            type: s.type,
            props: s.props ?? {},
          }))
        : DEFAULT_SITE,
    };
    setContent(normalized);
    setTitle(activeSite.title ?? "");
    setSeoTitle(activeSite.seo_title ?? "");
    setSeoDesc(activeSite.seo_description ?? "");
    setSelectedId(normalized.sections[0]?.id ?? null);
    historyRef.current = [];
    futureRef.current = [];
  }, [activeSite?.id]);

  const pushHistory = (next: Content) => {
    if (skipHistory.current) {
      skipHistory.current = false;
      return;
    }
    historyRef.current.push(content);
    if (historyRef.current.length > 100) historyRef.current.shift();
    futureRef.current = [];
    setContent(next);
  };
  const undo = () => {
    const p = historyRef.current.pop();
    if (!p) return;
    futureRef.current.push(content);
    skipHistory.current = true;
    setContent(p);
  };
  const redo = () => {
    const n = futureRef.current.pop();
    if (!n) return;
    historyRef.current.push(content);
    skipHistory.current = true;
    setContent(n);
  };

  const saveMut = useMutation({
    mutationFn: (v: { snapshot: boolean; label?: string }) =>
      save({
        data: {
          siteId: activeSite!.id,
          content,
          title,
          seoTitle,
          seoDescription: seoDesc,
          snapshot: v.snapshot,
          label: v.label,
        },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["builder"] }),
  });
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  useEffect(() => {
    if (!activeSite) return;
    const initial =
      JSON.stringify(activeSite.content ?? {}) === JSON.stringify(content) &&
      activeSite.title === title &&
      (activeSite.seo_title ?? "") === seoTitle &&
      (activeSite.seo_description ?? "") === seoDesc;
    if (initial) return;
    const t = setTimeout(
      () =>
        saveMut.mutate(
          { snapshot: true, label: "autosave" },
          { onSuccess: () => setSavedAt(new Date()) },
        ),
      1200,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, title, seoTitle, seoDesc, activeSite?.id]);

  const versionsQ = useQuery({
    queryKey: ["builder-versions", activeSite?.id],
    queryFn: () => listV({ data: { siteId: activeSite!.id } }),
    enabled: !!activeSite && showVersions,
  });

  const createMut = useMutation({
    mutationFn: (v: { slug: string; title: string; templateCode?: string }) => create({ data: v }),
    onSuccess: (site: any) => {
      qc.invalidateQueries({ queryKey: ["builder"] });
      setActiveSiteId(site.id);
    },
  });
  const publishMut = useMutation({
    mutationFn: (published: boolean) => publish({ data: { siteId: activeSite!.id, published } }),
    onSuccess: (s: any) => {
      qc.invalidateQueries({ queryKey: ["builder"] });
      setFlash(s.published ? `Published to ${s.slug}.ryzionos.com` : "Unpublished");
      setTimeout(() => setFlash(null), 2500);
    },
  });

  const aiMut = useMutation({
    mutationFn: () => aiCopy({ data: { siteId: activeSite?.id, prompt: aiPrompt, tone: aiTone } }),
    onSuccess: (o: any) => {
      const next = content.sections.map((s) => {
        if (s.type === "hero")
          return {
            ...s,
            props: {
              ...s.props,
              nameA: (o.headline ?? "").split(/\s*&\s*|\s+and\s+/i)[0] || s.props.nameA,
              nameB: (o.headline ?? "").split(/\s*&\s*|\s+and\s+/i)[1] || s.props.nameB,
              tagline: o.subheadline ?? s.props.tagline,
              ctaLabel: o.cta ?? s.props.ctaLabel,
            },
          };
        if (s.type === "story")
          return {
            ...s,
            props: {
              ...s.props,
              items: (o.story ?? "")
                .split(/\n+/)
                .slice(0, 3)
                .map((line: string, i: number) => ({
                  date: ["Then", "Now", "Next"][i] ?? "",
                  title: line.split(":")[0] ?? line,
                  body: line.split(":")[1] ?? "",
                })),
            },
          };
        return s;
      });
      pushHistory({ sections: next });
      if (!seoTitle) setSeoTitle(o.seo_title);
      if (!seoDesc) setSeoDesc(o.seo_description);
      setFlash("AI copy applied · ⌘Z to undo");
      setTimeout(() => setFlash(null), 3000);
    },
    onError: (e: any) => setFlash(String(e?.message ?? e).slice(0, 120)),
  });

  // Section ops
  const addSection = (type: SectionType) => {
    const spec = SECTION_CATALOG.find((s) => s.type === type)!;
    const s: Section = { id: uid(), type, props: JSON.parse(JSON.stringify(spec.defaults)) };
    pushHistory({ sections: [...content.sections, s] });
    setSelectedId(s.id);
    setTimeout(
      () =>
        scrollRef.current
          ?.querySelector(`[data-sid="${s.id}"]`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  };
  const move = (id: string, dir: -1 | 1) => {
    const i = content.sections.findIndex((s) => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= content.sections.length) return;
    const arr = [...content.sections];
    [arr[i], arr[j]] = [arr[j], arr[i]];
    pushHistory({ sections: arr });
  };
  const duplicate = (id: string) => {
    const s = content.sections.find((x) => x.id === id);
    if (!s) return;
    const copy: Section = { ...s, id: uid(), props: JSON.parse(JSON.stringify(s.props)) };
    const i = content.sections.findIndex((x) => x.id === id);
    const arr = [...content.sections];
    arr.splice(i + 1, 0, copy);
    pushHistory({ sections: arr });
  };
  const remove = (id: string) =>
    pushHistory({ sections: content.sections.filter((s) => s.id !== id) });
  const updateProps = (id: string, patch: Record<string, any>) => {
    pushHistory({
      sections: content.sections.map((s) =>
        s.id === id ? { ...s, props: { ...s.props, ...patch } } : s,
      ),
    });
  };
  const toggleHidden = (id: string) => {
    const n = new Set(hidden);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setHidden(n);
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (activeSite) saveMut.mutate({ snapshot: true, label: "manual" });
      }
      if (e.key === "Escape" && previewMode) setPreviewMode(false);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSite?.id, content, previewMode]);

  if (dataQ.isLoading) {
    return (
      <Layout activePath="/app/builder" breadcrumb={["Studio", "Website Builder"]}>
        <div className="flex items-center justify-center py-24 text-white/40">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading…
        </div>
      </Layout>
    );
  }
  if (!activeSite) {
    return (
      <Layout activePath="/app/builder" breadcrumb={["Studio", "Website Builder"]}>
        <NewSiteEmpty
          templates={dataQ.data?.templates ?? []}
          onCreate={(v) => createMut.mutate(v)}
          pending={createMut.isPending}
        />
      </Layout>
    );
  }

  const visibleSections = content.sections.filter((s) => !hidden.has(s.id));
  const canvasWidth = device === "m" ? 380 : device === "t" ? 720 : 1160;
  const selected = content.sections.find((s) => s.id === selectedId) ?? null;
  const selectedSpec = selected ? SECTION_CATALOG.find((c) => c.type === selected.type) : null;

  // FULLSCREEN PREVIEW MODE
  if (previewMode) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-black">
        <div className="flex items-center justify-between border-b border-white/10 bg-black/80 px-4 py-2 backdrop-blur">
          <button
            onClick={() => setPreviewMode(false)}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/80 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Exit preview
          </button>
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1">
            <button
              onClick={() => setDevice("d")}
              className={`rounded-lg p-1.5 ${device === "d" ? "bg-white text-black" : "text-white/60"}`}
            >
              <Monitor className="h-4 w-4" />
            </button>
            <button
              onClick={() => setDevice("t")}
              className={`rounded-lg p-1.5 ${device === "t" ? "bg-white text-black" : "text-white/60"}`}
            >
              <Tablet className="h-4 w-4" />
            </button>
            <button
              onClick={() => setDevice("m")}
              className={`rounded-lg p-1.5 ${device === "m" ? "bg-white text-black" : "text-white/60"}`}
            >
              <Smartphone className="h-4 w-4" />
            </button>
          </div>
          <div className="text-[11px] text-white/50">{activeSite.slug}.ryzionos.com · Preview</div>
        </div>
        <div className="flex-1 overflow-auto bg-neutral-900 p-6">
          <div
            className="mx-auto overflow-hidden rounded-3xl shadow-2xl ring-1 ring-white/10"
            style={{ maxWidth: canvasWidth, background: "#fbf7f2" }}
          >
            {visibleSections.map((s) => (
              <SectionRenderer key={s.id} section={s} isFirst={false} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <Layout activePath="/app/builder" breadcrumb={["Studio", "Website Builder", activeSite.title]}>
      {/* Top bar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <select
            value={activeSite.id}
            onChange={(e) => setActiveSiteId(e.target.value)}
            className="rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs text-white/80"
          >
            {dataQ.data?.sites.map((s: any) => (
              <option key={s.id} value={s.id} className="bg-black">
                {s.title}
              </option>
            ))}
          </select>
          <div className="min-w-0">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-w-0 bg-transparent text-xl font-semibold tracking-tight focus:outline-none"
            />
            <p className="mt-0.5 truncate text-[11px] text-white/50">
              {activeSite.slug}.ryzionos.com ·{" "}
              {savedAt
                ? `Saved ${savedAt.toLocaleTimeString()}`
                : saveMut.isPending
                  ? "Saving…"
                  : "All changes saved"}
              {activeSite.published && (
                <span className="ml-2 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                  Live
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {flash && (
            <span className="rounded-lg border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/10 px-3 py-1.5 text-[11px] text-[#a8bcff]">
              {flash}
            </span>
          )}
          <div className="flex items-center gap-1 rounded-xl border border-[var(--op-line-strong)] bg-white/5 p-1">
            <button
              onClick={undo}
              disabled={!historyRef.current.length}
              className="rounded-lg p-1.5 text-white/60 hover:text-white disabled:opacity-30"
              title="Undo ⌘Z"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              onClick={redo}
              disabled={!futureRef.current.length}
              className="rounded-lg p-1.5 text-white/60 hover:text-white disabled:opacity-30"
              title="Redo ⇧⌘Z"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <div className="mx-1 h-4 w-px bg-white/10" />
            <button
              onClick={() => setDevice("d")}
              className={`rounded-lg p-1.5 ${device === "d" ? "bg-white text-black" : "text-white/60"}`}
            >
              <Monitor className="h-4 w-4" />
            </button>
            <button
              onClick={() => setDevice("t")}
              className={`rounded-lg p-1.5 ${device === "t" ? "bg-white text-black" : "text-white/60"}`}
            >
              <Tablet className="h-4 w-4" />
            </button>
            <button
              onClick={() => setDevice("m")}
              className={`rounded-lg p-1.5 ${device === "m" ? "bg-white text-black" : "text-white/60"}`}
            >
              <Smartphone className="h-4 w-4" />
            </button>
          </div>
          <button
            onClick={() => setShowVersions((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs"
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>
          <button
            onClick={() => setPreviewMode(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs"
          >
            <Eye className="h-3.5 w-3.5" />
            Preview
          </button>
          <button
            onClick={() => publishMut.mutate(!activeSite.published)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#c99a3d] px-3 py-2 text-xs font-medium text-white"
          >
            <Globe className="h-3.5 w-3.5" />
            {activeSite.published ? "Unpublish" : "Publish"}
          </button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[240px_1fr_320px]">
        {/* LEFT — Sections rail */}
        <div className="space-y-2">
          <div className="flex items-center gap-1 rounded-xl border border-[var(--op-line-strong)] bg-white/5 p-1 text-[11px]">
            {(["add", "layers", "theme", "media"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setLeftTab(t)}
                className={`flex-1 rounded-lg px-2 py-1.5 capitalize ${leftTab === t ? "bg-white text-black" : "text-white/60"}`}
              >
                {t}
              </button>
            ))}
          </div>

          {leftTab === "add" && (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-3 backdrop-blur-xl">
              <div className="mb-2 text-[10px] uppercase tracking-widest text-white/40">
                Sections
              </div>
              <div className="grid max-h-[70vh] grid-cols-2 gap-2 overflow-y-auto pr-1">
                {SECTION_CATALOG.map((s) => (
                  <button
                    key={s.type}
                    onClick={() => addSection(s.type)}
                    className="group flex flex-col items-start gap-1.5 rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-left transition hover:border-[var(--op-brand)]/40 hover:bg-[var(--op-brand)]/5"
                  >
                    <s.icon className="h-4 w-4 text-[var(--op-brand)]" />
                    <div className="text-[11px] font-medium text-white/85 leading-tight">
                      {s.label}
                    </div>
                    <div className="text-[9px] leading-tight text-white/40">{s.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {leftTab === "layers" && (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-3 backdrop-blur-xl">
              <div className="mb-2 flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-white/40">
                <Layers className="h-3 w-3" />
                Page outline
              </div>
              <div className="max-h-[70vh] space-y-1 overflow-y-auto">
                {content.sections.map((s, i) => {
                  const spec = SECTION_CATALOG.find((c) => c.type === s.type);
                  if (!spec) return null;
                  const isSel = s.id === selectedId;
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        setSelectedId(s.id);
                        scrollRef.current
                          ?.querySelector(`[data-sid="${s.id}"]`)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                      className={`group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs ${isSel ? "bg-[var(--op-brand)]/15 text-white" : "text-white/70 hover:bg-white/5"}`}
                    >
                      <GripVertical className="h-3 w-3 text-white/30" />
                      <spec.icon className="h-3.5 w-3.5 text-[var(--op-brand)]" />
                      <span className="flex-1 truncate">{spec.label}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          move(s.id, -1);
                        }}
                        disabled={i === 0}
                        className="text-white/30 hover:text-white disabled:opacity-20"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          move(s.id, 1);
                        }}
                        disabled={i === content.sections.length - 1}
                        className="text-white/30 hover:text-white disabled:opacity-20"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleHidden(s.id);
                        }}
                        className="text-white/30 hover:text-white"
                      >
                        {hidden.has(s.id) ? (
                          <EyeOff className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicate(s.id);
                        }}
                        className="text-white/30 hover:text-white"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(s.id);
                        }}
                        className="text-white/30 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
                {content.sections.length === 0 && (
                  <div className="text-[11px] text-white/40">No sections yet.</div>
                )}
              </div>
            </div>
          )}

          {leftTab === "theme" && (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 backdrop-blur-xl">
              <div className="mb-2 flex items-center gap-1.5 text-[10px] uppercase tracking-widest text-white/40">
                <Palette className="h-3 w-3" />
                Theme
              </div>
              <div className="space-y-3 text-[11px] text-white/70">
                <div>
                  <div className="mb-1.5 text-white/50">Palette</div>
                  <div className="flex gap-1.5">
                    {["#c99a3d", "#8a6a2a", "#a34b6a", "#3a5a3d", "#1a1730"].map((c) => (
                      <div
                        key={c}
                        className="h-6 w-6 rounded-md ring-1 ring-white/10"
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-white/50">Display font</div>
                  <div
                    className="rounded-lg border border-white/10 bg-black/20 px-2 py-1.5"
                    style={{ fontFamily: "'Instrument Serif', serif", fontSize: 18 }}
                  >
                    Instrument Serif
                  </div>
                </div>
              </div>
            </div>
          )}

          {leftTab === "media" && (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 backdrop-blur-xl text-[11px] text-white/60">
              Media library opens from any image field on the right panel.
            </div>
          )}
        </div>

        {/* CENTER — Scrollable canvas */}
        <div className="relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-neutral-950/60 backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/5 px-4 py-2 text-[11px] text-white/40">
            <span>
              {content.sections.length} sections · {hidden.size} hidden
            </span>
            <span>{canvasWidth}px × scroll</span>
          </div>
          <div ref={scrollRef} className="max-h-[calc(100vh-220px)] overflow-y-auto p-6">
            <div
              className="mx-auto overflow-hidden rounded-2xl shadow-2xl ring-1 ring-black/10"
              style={{ maxWidth: canvasWidth, background: "#fbf7f2" }}
            >
              {visibleSections.length === 0 ? (
                <div className="flex h-96 items-center justify-center text-sm text-[#1a1730]/50">
                  Add a section from the left to begin.
                </div>
              ) : (
                visibleSections.map((s) => {
                  const spec = SECTION_CATALOG.find((c) => c.type === s.type);
                  if (!spec) return null;
                  const isSel = s.id === selectedId;
                  return (
                    <div
                      key={s.id}
                      data-sid={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`relative cursor-pointer transition ${isSel ? "outline outline-2 -outline-offset-2 outline-[#c99a3d]" : "hover:outline hover:outline-1 hover:-outline-offset-1 hover:outline-[#c99a3d]/40"}`}
                    >
                      <div
                        className={`absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium uppercase tracking-widest transition ${isSel ? "bg-[#c99a3d] text-white" : "bg-black/60 text-white opacity-0 group-hover:opacity-100"}`}
                        style={{ opacity: isSel ? 1 : undefined }}
                      >
                        <spec.icon className="h-3 w-3" />
                        {spec.label}
                      </div>
                      <SectionRenderer section={s} isFirst={false} />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT — Inspector */}
        <div className="space-y-3">
          {showVersions && (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 backdrop-blur-xl">
              <div className="mb-3 flex items-center justify-between text-[10px] uppercase tracking-widest text-white/40">
                <span className="inline-flex items-center gap-1.5">
                  <History className="h-3 w-3" />
                  Versions
                </span>
                <button
                  onClick={() => setShowVersions(false)}
                  className="text-white/40 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="space-y-1 text-xs">
                {(versionsQ.data ?? []).map((v: any) => (
                  <button
                    key={v.id}
                    onClick={async () => {
                      await restore({ data: { versionId: v.id } });
                      qc.invalidateQueries({ queryKey: ["builder"] });
                      setFlash("Restored");
                      setTimeout(() => setFlash(null), 2000);
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-white/5 bg-white/[0.02] px-2 py-1.5 text-left hover:border-white/20"
                  >
                    <span className="text-white/70">{v.label}</span>
                    <span className="text-[10px] text-white/40">
                      {new Date(v.created_at).toLocaleTimeString()}
                    </span>
                  </button>
                ))}
                {versionsQ.data?.length === 0 && (
                  <div className="text-white/40">No versions yet.</div>
                )}
              </div>
            </div>
          )}

          {selected && selectedSpec ? (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
              <div className="border-b border-white/5 p-4">
                <div className="inline-flex items-center gap-2 text-sm font-medium">
                  <selectedSpec.icon className="h-4 w-4 text-[var(--op-brand)]" />
                  {selectedSpec.label}
                </div>
                <div className="mt-0.5 text-[11px] text-white/40">{selectedSpec.sub}</div>
              </div>
              <div className="flex items-center gap-1 border-b border-white/5 px-3 py-2 text-[11px]">
                {(["content", "style"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setRightTab(t)}
                    className={`rounded-lg px-3 py-1 capitalize ${rightTab === t ? "bg-white text-black" : "text-white/60"}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="max-h-[52vh] overflow-y-auto p-4">
                {rightTab === "content" ? (
                  <ContentEditor
                    section={selected}
                    onChange={(patch) => updateProps(selected.id, patch)}
                  />
                ) : (
                  <StyleEditor />
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 text-center text-[11px] text-white/40 backdrop-blur-xl">
              Select a section on the canvas to edit its content and style.
            </div>
          )}

          <div className="rounded-2xl border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/8 p-4">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5 text-[var(--op-brand)]" />
              AI Copy
            </div>
            <textarea
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              rows={2}
              className="mt-2 w-full resize-none rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] leading-relaxed focus:border-[var(--op-brand)]/50 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1">
              {tones.map((t) => (
                <button
                  key={t}
                  onClick={() => setAiTone(t)}
                  className={`rounded-md px-2 py-0.5 text-[10px] capitalize ${aiTone === t ? "bg-white text-black" : "border border-white/10 text-white/60"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <button
              onClick={() => aiMut.mutate()}
              disabled={aiMut.isPending}
              className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-medium text-black disabled:opacity-60"
            >
              {aiMut.isPending ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {aiMut.isPending ? "Generating…" : "Regenerate hero + story"}
            </button>
          </div>

          <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 backdrop-blur-xl">
            <div className="mb-2 text-[10px] uppercase tracking-widest text-white/40">SEO</div>
            <label className="block text-[11px]">
              <span className="text-white/50">
                Title{" "}
                <span className={seoTitle.length > 60 ? "text-rose-300" : ""}>
                  ({seoTitle.length}/60)
                </span>
              </span>
              <input
                value={seoTitle}
                onChange={(e) => setSeoTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 focus:outline-none"
              />
            </label>
            <label className="mt-2 block text-[11px]">
              <span className="text-white/50">
                Description{" "}
                <span className={seoDesc.length > 155 ? "text-rose-300" : ""}>
                  ({seoDesc.length}/155)
                </span>
              </span>
              <textarea
                value={seoDesc}
                onChange={(e) => setSeoDesc(e.target.value)}
                rows={2}
                className="mt-1 w-full resize-none rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 focus:outline-none"
              />
            </label>
          </div>
        </div>
      </div>
    </Layout>
  );
}

// -------- Content editor: dynamic per section --------
function ContentEditor({
  section,
  onChange,
}: {
  section: Section;
  onChange: (patch: Record<string, any>) => void;
}) {
  const p = section.props ?? {};
  const T = (label: string, key: string, ph?: string, area?: boolean) => (
    <label className="block text-[11px]">
      <span className="text-white/45 uppercase tracking-widest text-[10px]">{label}</span>
      {area ? (
        <textarea
          rows={3}
          value={p[key] ?? ""}
          placeholder={ph}
          onChange={(e) => onChange({ [key]: e.target.value })}
          className="mt-1 w-full resize-none rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 focus:outline-none"
        />
      ) : (
        <input
          value={p[key] ?? ""}
          placeholder={ph}
          onChange={(e) => onChange({ [key]: e.target.value })}
          className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 focus:outline-none"
        />
      )}
    </label>
  );

  const List = <T,>(
    key: string,
    rows: T[],
    render: (r: T, i: number, patch: (v: Partial<T>) => void, del: () => void) => any,
    empty: T,
  ) => (
    <div className="space-y-2">
      {(rows ?? []).map((r, i) => (
        <div key={i} className="rounded-lg border border-white/5 bg-white/[0.02] p-2">
          {render(
            r,
            i,
            (v) =>
              onChange({ [key]: (rows as any[]).map((x, j) => (j === i ? { ...x, ...v } : x)) }),
            () => onChange({ [key]: (rows as any[]).filter((_, j) => j !== i) }),
          )}
        </div>
      ))}
      <button
        onClick={() => onChange({ [key]: [...(rows ?? []), empty] })}
        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-white/70"
      >
        <Plus className="h-3 w-3" />
        Add item
      </button>
    </div>
  );

  switch (section.type) {
    case "hero":
      return (
        <div className="space-y-3">
          {T("Eyebrow", "eyebrow")}
          {T("Name A", "nameA")}
          {T("Name B", "nameB")}
          {T("Joiner", "joiner", "&")}
          {T("Tagline", "tagline")}
          {T("Date label", "dateLabel")}
          {T("Venue line", "venueLine")}
          {T("CTA label", "ctaLabel")}
          {T("CTA link", "ctaHref")}
          {T("Hashtag", "hashtag")}
          {T("Target date", "targetDate", "2026-08-20T18:00:00")}
        </div>
      );
    case "countdown":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Target date", "targetDate")}
        </div>
      );
    case "couple":
      return (
        <div className="space-y-3">
          <div className="text-[10px] uppercase tracking-widest text-white/40">Bride</div>
          <input
            value={p.bride?.name ?? ""}
            placeholder="Name"
            onChange={(e) => onChange({ bride: { ...p.bride, name: e.target.value } })}
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <input
            value={p.bride?.role ?? ""}
            placeholder="Role"
            onChange={(e) => onChange({ bride: { ...p.bride, role: e.target.value } })}
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <textarea
            rows={2}
            value={p.bride?.bio ?? ""}
            placeholder="Bio"
            onChange={(e) => onChange({ bride: { ...p.bride, bio: e.target.value } })}
            className="w-full resize-none rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <div className="text-[10px] uppercase tracking-widest text-white/40">Groom</div>
          <input
            value={p.groom?.name ?? ""}
            placeholder="Name"
            onChange={(e) => onChange({ groom: { ...p.groom, name: e.target.value } })}
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <input
            value={p.groom?.role ?? ""}
            placeholder="Role"
            onChange={(e) => onChange({ groom: { ...p.groom, role: e.target.value } })}
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <textarea
            rows={2}
            value={p.groom?.bio ?? ""}
            placeholder="Bio"
            onChange={(e) => onChange({ groom: { ...p.groom, bio: e.target.value } })}
            className="w-full resize-none rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
        </div>
      );
    case "story":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "items",
            p.items ?? [],
            (r, _i, patch, del) => (
              <div className="space-y-1.5">
                <input
                  value={r.date ?? ""}
                  placeholder="Date"
                  onChange={(e) => patch({ date: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.title ?? ""}
                  placeholder="Title"
                  onChange={(e) => patch({ title: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={r.body ?? ""}
                  placeholder="Body"
                  onChange={(e) => patch({ body: e.target.value })}
                  className="w-full resize-none rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-[10px] text-white/40 hover:text-rose-300">
                  Remove
                </button>
              </div>
            ),
            { date: "", title: "", body: "" },
          )}
        </div>
      );
    case "parents":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          <input
            value={p.brideParents?.line1 ?? ""}
            placeholder="Bride's parents line 1"
            onChange={(e) =>
              onChange({ brideParents: { ...p.brideParents, line1: e.target.value } })
            }
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <input
            value={p.brideParents?.line2 ?? ""}
            placeholder="Line 2"
            onChange={(e) =>
              onChange({ brideParents: { ...p.brideParents, line2: e.target.value } })
            }
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <input
            value={p.groomParents?.line1 ?? ""}
            placeholder="Groom's parents line 1"
            onChange={(e) =>
              onChange({ groomParents: { ...p.groomParents, line1: e.target.value } })
            }
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
          <input
            value={p.groomParents?.line2 ?? ""}
            placeholder="Line 2"
            onChange={(e) =>
              onChange({ groomParents: { ...p.groomParents, line2: e.target.value } })
            }
            className="w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] focus:outline-none"
          />
        </div>
      );
    case "family":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "members",
            p.members ?? [],
            (r, _i, patch, del) => (
              <div className="flex gap-1.5">
                <input
                  value={r.name ?? ""}
                  placeholder="Name"
                  onChange={(e) => patch({ name: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.role ?? ""}
                  placeholder="Role"
                  onChange={(e) => patch({ role: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-white/40 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ),
            { name: "", role: "" },
          )}
        </div>
      );
    case "events":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "events",
            p.events ?? [],
            (r, _i, patch, del) => (
              <div className="space-y-1.5">
                <input
                  value={r.name ?? ""}
                  placeholder="Event"
                  onChange={(e) => patch({ name: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <div className="flex gap-1.5">
                  <input
                    value={r.date ?? ""}
                    placeholder="Date"
                    onChange={(e) => patch({ date: e.target.value })}
                    className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                  />
                  <input
                    value={r.time ?? ""}
                    placeholder="Time"
                    onChange={(e) => patch({ time: e.target.value })}
                    className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                  />
                </div>
                <input
                  value={r.venue ?? ""}
                  placeholder="Venue"
                  onChange={(e) => patch({ venue: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-[10px] text-white/40 hover:text-rose-300">
                  Remove
                </button>
              </div>
            ),
            { name: "", date: "", time: "", venue: "" },
          )}
        </div>
      );
    case "schedule":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "rows",
            p.rows ?? [],
            (r, _i, patch, del) => (
              <div className="flex gap-1.5">
                <input
                  value={r.time ?? ""}
                  placeholder="Time"
                  onChange={(e) => patch({ time: e.target.value })}
                  className="w-24 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.event ?? ""}
                  placeholder="Event"
                  onChange={(e) => patch({ event: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-white/40 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ),
            { time: "", event: "" },
          )}
        </div>
      );
    case "venue":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Venue name", "name")}
          {T("Address", "address", "", true)}
          {T("Note", "note", "", true)}
        </div>
      );
    case "map":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Search query", "query")}
          {T("Note", "note")}
        </div>
      );
    case "accommodation":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "hotels",
            p.hotels ?? [],
            (r, _i, patch, del) => (
              <div className="space-y-1.5">
                <input
                  value={r.name ?? ""}
                  placeholder="Hotel"
                  onChange={(e) => patch({ name: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.tier ?? ""}
                  placeholder="Tier"
                  onChange={(e) => patch({ tier: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.note ?? ""}
                  placeholder="Note"
                  onChange={(e) => patch({ note: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-[10px] text-white/40 hover:text-rose-300">
                  Remove
                </button>
              </div>
            ),
            { name: "", tier: "", note: "" },
          )}
        </div>
      );
    case "travel":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Airport", "airport")}
          {List<string>(
            "tips",
            p.tips ?? [],
            (r, i, _patch, del) => (
              <div className="flex gap-1.5">
                <input
                  value={r}
                  onChange={(e) =>
                    onChange({
                      tips: (p.tips ?? []).map((x: string, j: number) =>
                        j === i ? e.target.value : x,
                      ),
                    })
                  }
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-white/40 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ),
            "",
          )}
        </div>
      );
    case "gallery":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<string>(
            "images",
            p.images ?? [],
            (r, i, _patch, del) => (
              <div className="flex gap-1.5">
                <input
                  value={r}
                  placeholder="https://…"
                  onChange={(e) =>
                    onChange({
                      images: (p.images ?? []).map((x: string, j: number) =>
                        j === i ? e.target.value : x,
                      ),
                    })
                  }
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-white/40 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ),
            "",
          )}
        </div>
      );
    case "videos":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Embed URL", "embedUrl", "https://www.youtube.com/embed/…")}
          {T("Poster image", "poster")}
        </div>
      );
    case "rsvp":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Deadline", "deadline")}
          {T("Yes label", "yesLabel")}
          {T("No label", "noLabel")}
        </div>
      );
    case "registry":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Note", "note", "", true)}
          {List<any>(
            "items",
            p.items ?? [],
            (r, _i, patch, del) => (
              <div className="flex gap-1.5">
                <input
                  value={r.label ?? ""}
                  placeholder="Label"
                  onChange={(e) => patch({ label: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.href ?? ""}
                  placeholder="URL"
                  onChange={(e) => patch({ href: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-white/40 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ),
            { label: "", href: "" },
          )}
        </div>
      );
    case "upi":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("UPI ID", "upiId", "name@bank")}
          {T("Note", "note")}
        </div>
      );
    case "blessing":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {T("Placeholder", "placeholder")}
        </div>
      );
    case "faq":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "items",
            p.items ?? [],
            (r, _i, patch, del) => (
              <div className="space-y-1.5">
                <input
                  value={r.q ?? ""}
                  placeholder="Question"
                  onChange={(e) => patch({ q: e.target.value })}
                  className="w-full rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={r.a ?? ""}
                  placeholder="Answer"
                  onChange={(e) => patch({ a: e.target.value })}
                  className="w-full resize-none rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-[10px] text-white/40 hover:text-rose-300">
                  Remove
                </button>
              </div>
            ),
            { q: "", a: "" },
          )}
        </div>
      );
    case "contact":
      return (
        <div className="space-y-3">
          {T("Title", "title")}
          {List<any>(
            "contacts",
            p.contacts ?? [],
            (r, _i, patch, del) => (
              <div className="flex gap-1.5">
                <input
                  value={r.name ?? ""}
                  placeholder="Name"
                  onChange={(e) => patch({ name: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <input
                  value={r.phone ?? ""}
                  placeholder="Phone"
                  onChange={(e) => patch({ phone: e.target.value })}
                  className="flex-1 rounded border border-white/10 bg-black/30 px-2 py-1 text-[11px] focus:outline-none"
                />
                <button onClick={del} className="text-white/40 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ),
            { name: "", phone: "" },
          )}
        </div>
      );
    case "footer":
      return (
        <div className="space-y-3">
          {T("Hashtag", "hashtag")}
          {T("Tagline", "tagline")}
        </div>
      );
    default:
      return <div className="text-[11px] text-white/40">No content options.</div>;
  }
}

function StyleEditor() {
  return (
    <div className="space-y-4 text-[11px] text-white/70">
      <div>
        <div className="mb-1.5 text-[10px] uppercase tracking-widest text-white/40">Padding</div>
        <div className="flex gap-1.5">
          {["S", "M", "L", "XL"].map((s) => (
            <button key={s} className="flex-1 rounded-lg border border-white/10 bg-white/5 py-1.5">
              {s}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-[10px] uppercase tracking-widest text-white/40">Background</div>
        <div className="flex gap-1.5">
          {["#fbf7f2", "#ffffff", "#fff4e6", "#f7ecdd", "#1a1730"].map((c) => (
            <div
              key={c}
              className="h-7 w-7 rounded-md ring-1 ring-white/10"
              style={{ background: c }}
            />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-[10px] uppercase tracking-widest text-white/40">Alignment</div>
        <div className="flex gap-1.5">
          {["Left", "Center", "Right"].map((s) => (
            <button key={s} className="flex-1 rounded-lg border border-white/10 bg-white/5 py-1.5">
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-lg border border-white/5 bg-white/[0.02] p-2 text-[10px] text-white/40">
        Global tokens live in Theme. Per-section overrides land here in the next drop.
      </div>
    </div>
  );
}

function NewSiteEmpty({
  templates,
  onCreate,
  pending,
}: {
  templates: any[];
  onCreate: (v: { slug: string; title: string; templateCode?: string }) => void;
  pending: boolean;
}) {
  const [title, setTitle] = useState("Aarav & Sneha");
  const [slug, setSlug] = useState("aarav-sneha");
  const [tpl, setTpl] = useState<string | undefined>(templates[0]?.code);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 flex items-center gap-2 text-xs text-white/50">
        <FileText className="h-3.5 w-3.5" />
        No sites yet — spin one up in 20 seconds.
      </div>
      <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-8 backdrop-blur-xl">
        <h1 className="text-3xl font-semibold tracking-tight">New wedding site</h1>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="block text-xs">
            <span className="text-white/50">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--op-line-strong)] bg-white/[0.02] px-3 py-2 focus:border-[var(--op-brand)]/40 focus:outline-none"
            />
          </label>
          <label className="block text-xs">
            <span className="text-white/50">Subdomain</span>
            <div className="mt-1 flex items-center rounded-lg border border-[var(--op-line-strong)] bg-white/[0.02] focus-within:border-[var(--op-brand)]/40">
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
                className="flex-1 bg-transparent px-3 py-2 focus:outline-none"
              />
              <span className="pr-3 text-white/40">.ryzionos.com</span>
            </div>
          </label>
        </div>
        <div className="mt-6">
          <div className="mb-2 text-[11px] uppercase tracking-widest text-white/40">
            Starting template
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            {templates.map((t: any) => (
              <button
                key={t.code}
                onClick={() => setTpl(t.code)}
                className={`overflow-hidden rounded-xl border p-2 text-left transition ${tpl === t.code ? "border-[var(--op-brand)]/60 bg-[var(--op-brand)]/5" : "border-[var(--op-line-strong)] bg-white/[0.02]"}`}
              >
                <div className={`h-16 rounded-lg bg-gradient-to-br ${t.tint}`} />
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span>{t.name}</span>
                  {tpl === t.code && <Check className="h-3.5 w-3.5 text-[var(--op-brand)]" />}
                </div>
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={() => onCreate({ title, slug, templateCode: tpl })}
          disabled={pending || !title || !slug}
          className="mt-8 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium text-black disabled:opacity-60"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Create site
        </button>
      </div>
    </div>
  );
}
