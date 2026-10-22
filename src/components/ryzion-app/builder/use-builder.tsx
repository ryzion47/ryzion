"use client";

import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  createSection,
  type BuilderDocument,
  type BuilderSection,
  type SectionType,
  defaultDocument,
  THEME_PRESETS,
  instantiateTemplate,
  applyTemplateToDocument,
  syncDocumentWithAccount,
  WEBSITE_TEMPLATES,
  DEFAULT_TEMPLATE,
  canUseTemplate,
  canUsePremiumDesigns,
  type WebsiteTemplateDef,
} from "@/lib/builder-types";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTemplateCatalog } from "@/hooks/use-template-catalog";
import {
  getBuilderDocument,
  updateBuilderDocument,
  getInvitationAccount,
  selectInvitationTemplate,
} from "@/lib/invitation.functions";

export type Device = "desktop" | "tablet" | "mobile";

export interface BuilderState {
  status: "loading" | "ready";
  websiteId: string;
  doc: BuilderDocument;
  selectedId: string | null;
  device: Device;
  previewing: boolean;
  dirty: boolean;
  saving: boolean;
  savedAt: string | null;
  past: BuilderDocument[];
  future: BuilderDocument[];
}

export type Action =
  | { type: "loaded"; payload: { websiteId: string; doc: BuilderDocument } }
  | { type: "replace-doc"; doc: BuilderDocument; keepHistory?: boolean }
  | {
      type: "patch-section";
      id: string;
      patch: Partial<Pick<BuilderSection, "title" | "isVisible">>;
    }
  | { type: "patch-data"; id: string; data: Record<string, unknown> }
  | { type: "patch-style"; id: string; style: BuilderSection["style"] }
  | { type: "add-section"; sectionType: SectionType; afterId?: string | null }
  | { type: "remove-section"; id: string }
  | { type: "duplicate-section"; id: string }
  | { type: "move-section"; id: string; dir: -1 | 1 }
  | { type: "reorder"; ids: string[] }
  | { type: "patch-theme"; patch: Partial<BuilderDocument["theme"]> }
  | { type: "patch-settings"; patch: Partial<BuilderDocument["settings"]> }
  | { type: "select"; id: string | null }
  | { type: "device"; device: Device }
  | { type: "preview"; on: boolean }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "save-start" }
  /** `savedDoc` is the document that was sent; omitted when the save failed. */
  | { type: "save-done"; savedAt: string; savedDoc?: BuilderDocument }
  | { type: "published" };

const HISTORY_LIMIT = 40;

function withHistory(state: BuilderState, doc: BuilderDocument): BuilderState {
  return {
    ...state,
    doc,
    dirty: true,
    past: [...state.past.slice(-HISTORY_LIMIT + 1), state.doc],
    future: [],
  };
}

function mutateSections(
  state: BuilderState,
  fn: (s: BuilderSection[]) => BuilderSection[],
): BuilderState {
  return withHistory(state, { ...state.doc, sections: fn(state.doc.sections) });
}

/** Exported for tests. */
export function reducer(state: BuilderState, action: Action): BuilderState {
  switch (action.type) {
    case "loaded":
      return {
        ...state,
        status: "ready",
        websiteId: action.payload.websiteId,
        doc: action.payload.doc,
        selectedId: action.payload.doc.sections[0]?.id ?? null,
        past: [],
        future: [],
        dirty: false,
      };
    case "replace-doc":
      return action.keepHistory
        ? withHistory(state, action.doc)
        : {
            ...state,
            doc: action.doc,
            past: [],
            future: [],
            dirty: true,
            selectedId: action.doc.sections[0]?.id ?? null,
          };
    case "patch-section":
      return mutateSections(state, (list) =>
        list.map((s) => (s.id === action.id ? { ...s, ...action.patch } : s)),
      );
    case "patch-data":
      return mutateSections(state, (list) =>
        list.map((s) => (s.id === action.id ? { ...s, data: { ...s.data, ...action.data } } : s)),
      );
    case "patch-style":
      return mutateSections(state, (list) =>
        list.map((s) =>
          s.id === action.id ? { ...s, style: { ...s.style, ...action.style } } : s,
        ),
      );
    case "add-section": {
      const section = createSection(action.sectionType);
      const next = mutateSections(state, (list) => {
        const at = action.afterId
          ? list.findIndex((s) => s.id === action.afterId) + 1
          : list.length;
        return [...list.slice(0, at), section, ...list.slice(at)];
      });
      return { ...next, selectedId: section.id };
    }
    case "remove-section": {
      const next = mutateSections(state, (list) => list.filter((s) => s.id !== action.id));
      return { ...next, selectedId: state.selectedId === action.id ? null : state.selectedId };
    }
    case "duplicate-section": {
      let copyId: string | null = null;
      const next = mutateSections(state, (list) => {
        const i = list.findIndex((s) => s.id === action.id);
        if (i < 0) return list;
        const src = list[i]!;
        const copy: BuilderSection = JSON.parse(JSON.stringify(src));
        copy.id = createSection(src.type).id;
        copy.title = src.title ? `${src.title} copy` : src.title;
        copyId = copy.id;
        return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)];
      });
      return { ...next, selectedId: copyId ?? next.selectedId };
    }
    case "move-section":
      return mutateSections(state, (list) => {
        const i = list.findIndex((s) => s.id === action.id);
        const j = i + action.dir;
        if (i < 0 || j < 0 || j >= list.length) return list;
        const next = list.slice();
        [next[i], next[j]] = [next[j]!, next[i]!];
        return next;
      });
    case "reorder":
      return mutateSections(state, (list) => {
        const byId = new Map(list.map((s) => [s.id, s]));
        const next = action.ids.map((id) => byId.get(id)).filter(Boolean) as BuilderSection[];
        return next.length === list.length ? next : list;
      });
    case "patch-theme":
      return withHistory(state, { ...state.doc, theme: { ...state.doc.theme, ...action.patch } });
    case "patch-settings":
      return withHistory(state, {
        ...state.doc,
        settings: { ...state.doc.settings, ...action.patch },
      });
    case "select":
      return { ...state, selectedId: action.id };
    case "device":
      return { ...state, device: action.device };
    case "preview":
      return { ...state, previewing: action.on };
    case "undo": {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return {
        ...state,
        doc: prev,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future],
        dirty: true,
      };
    }
    case "redo": {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...state,
        doc: next,
        past: [...state.past, state.doc],
        future: state.future.slice(1),
        dirty: true,
      };
    }
    case "save-start":
      return { ...state, saving: true };
    case "save-done":
      return {
        ...state,
        saving: false,
        // Only clean if nothing changed while the save was in flight. Every edit produces a new
        // doc object, so this is an exact check. Clearing `dirty` unconditionally dropped any
        // edit made during a save (saves take 1–2 s) — it was marked saved but never sent, so a
        // deletion made right after typing came back on reopen. A failed save stays dirty and
        // autosave retries it.
        dirty: action.savedDoc ? state.doc !== action.savedDoc : state.dirty,
        savedAt: action.savedAt,
      };
    default:
      return state;
  }
}

interface BuilderApi {
  state: BuilderState;
  dispatch: React.Dispatch<Action>;
  selected: BuilderSection | null;
  saveNow: () => Promise<void>;
  /** Resolves to the newly built document, or `null` if `templateId` is unknown. */
  applyTemplate: (templateId: string) => Promise<BuilderDocument | null>;
  /** Which of the account's websites is open: 1, or 2 on Invitation Pro. */
  site: 1 | 2;
  /** Whether this account has a second website to switch to. */
  hasSecondSite: boolean;
  /** Paid Invitation Pro — may use Premium designs. */
  isPro: boolean;
  /** Built-in + published imported templates. */
  templates: WebsiteTemplateDef[];
  /** The account's event type (WEDDING, BIRTHDAY…): drives field labels and section names. */
  eventType: string | undefined;
  findTemplate: (id: string | null | undefined) => WebsiteTemplateDef | undefined;
}

const BuilderContext = React.createContext<BuilderApi | null>(null);

export function useBuilder(): BuilderApi {
  const ctx = React.useContext(BuilderContext);
  if (!ctx) throw new Error("useBuilder must be used inside <BuilderProvider>");
  return ctx;
}

const AUTOSAVE_MS = 3000; // Autosave faster for smoother UX
/** Stay under Vercel's 4.5 MB request-body limit, with room for the request envelope. */
const MAX_DOC_CHARS = 4_000_000;
const SAVE_FAILED_TOAST = "builder-save-failed";

export function BuilderProvider({
  invitationId,
  site = 1,
  hasSecondSite = false,
  children,
}: {
  invitationId: string;
  /** Website 2 is Invitation Pro's second, independent site — its own document and template. */
  site?: 1 | 2;
  hasSecondSite?: boolean;
  children: React.ReactNode;
}) {
  const [state, dispatch] = React.useReducer(reducer, {
    status: "loading",
    websiteId: invitationId,
    doc: { theme: {} as BuilderDocument["theme"], sections: [], settings: {} },
    selectedId: null,
    device: "desktop",
    previewing: false,
    dirty: false,
    saving: false,
    savedAt: null,
    past: [],
    future: [],
  });

  const getAccount = useServerFn(getInvitationAccount);
  const { data: account, isLoading: accountLoading } = useQuery({
    queryKey: ["invitation-account-builder", invitationId],
    queryFn: () => getAccount({ data: invitationId }),
  });

  const catalog = useTemplateCatalog();
  const catalogRef = React.useRef(catalog);
  catalogRef.current = catalog;

  // The account's template_id, as last written. The Publish page's "Design" label and the Premium
  // checkout lock read it, and switching design here never updated it: a site moved from a
  // Premium design to a Standard one stayed locked out of the ₹499 plan.
  const queryClient = useQueryClient();
  const syncedTemplateRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!account) return;
    const a = account as { template_id?: string | null; secondary_template_id?: string | null };
    syncedTemplateRef.current = (site === 2 ? a.secondary_template_id : a.template_id) ?? null;
  }, [account, site]);

  // Initial load
  React.useEffect(() => {
    // Wait for the catalogue too: ?previewTemplate may name an imported template.
    if (accountLoading || !catalog.ready) return;

    let cancelled = false;
    getBuilderDocument({ data: { targetUserId: invitationId, site } })
      .then((res) => {
        if (cancelled) return;
        let baseDoc = (res || defaultDocument()) as BuilderDocument;

        // Heal website 1 from the account's saved names/date/venue. Website 2 is an independent
        // site and keeps exactly what was written for it.
        if (account && site === 1) {
          baseDoc = syncDocumentWithAccount(baseDoc, account);
        }

        // Check for previewTemplate parameter in URL
        const params = new URLSearchParams(window.location.search);
        const pTplId = params.get("previewTemplate");
        if (pTplId) {
          const tpl = catalogRef.current.find(pTplId);
          if (tpl) {
            baseDoc = applyTemplateToDocument(baseDoc, tpl, account);
          }
        }

        dispatch({
          type: "loaded",
          payload: {
            websiteId: invitationId,
            doc: baseDoc,
          },
        });
      })
      .catch((err) => {
        console.error("Error loading builder document, using fallback:", err);
        if (cancelled) return;

        let baseDoc = defaultDocument();
        if (account) {
          baseDoc = applyTemplateToDocument(baseDoc, DEFAULT_TEMPLATE, account);
        }
        dispatch({
          type: "loaded",
          payload: {
            websiteId: invitationId,
            doc: baseDoc,
          },
        });
      });
    return () => {
      cancelled = true;
    };
  }, [invitationId, account, accountLoading, site, catalog.ready]);

  const stateRef = React.useRef(state);
  stateRef.current = state;

  // Premium designs are an Invitation Pro feature. Every way the builder applies a design
  // (Templates tab, preview banner, auto-apply on save) goes through applyTemplate, so the gate
  // lives here once. The server enforces it too (selectInvitationTemplate).
  // Chose Invitation Pro (payment comes at publish) — see canUsePremiumDesigns.
  const isPro = canUsePremiumDesigns(account as any);

  const applyTemplate = React.useCallback(
    async (templateId: string) => {
      const s = stateRef.current;
      const tpl = catalogRef.current.find(templateId);
      if (tpl) {
        if (!canUseTemplate(tpl, isPro)) {
          toast.error(`${tpl.name} is an Invitation Pro design.`);
          return null;
        }
        const doc = applyTemplateToDocument(s.doc, tpl, account);
        dispatch({ type: "replace-doc", doc, keepHistory: true });
        return doc;
      }
      return null;
    },
    [account, isPro],
  );

  const saveNow = React.useCallback(async () => {
    const s = stateRef.current;
    if (s.status !== "ready" || s.saving) return;

    let docToSave = s.doc;

    // Auto-confirm/use template if in preview mode when saving
    const params = new URLSearchParams(window.location.search);
    const pTplId = params.get("previewTemplate");
    // Previewing a Premium design without Invitation Pro is look-only: the previewed design is
    // already in the editor, so saving here would quietly keep it. Don't save at all.
    const previewTpl = catalogRef.current.find(pTplId);
    if (previewTpl && !canUseTemplate(previewTpl, isPro)) return;
    if (pTplId) {
      const newDoc = await applyTemplate(pTplId);
      if (newDoc) docToSave = newDoc;
      // Drop ?previewTemplate but keep ?site, so a reload reopens the same website.
      window.history.replaceState({}, "", window.location.pathname + (site === 2 ? "?site=2" : ""));
    }

    dispatch({ type: "save-start" });
    try {
      // The server rejects request bodies over 4.5 MB with a bare 413. Catch it here with a
      // message that says what to do. Only a site with photos embedded before uploads moved to
      // storage can get this big.
      if (JSON.stringify(docToSave).length > MAX_DOC_CHARS) {
        throw new Error(
          "This website is too large to save. Remove a photo or video and upload it again.",
        );
      }
      await updateBuilderDocument({ data: { doc: docToSave, invitationId, site } });
      dispatch({
        type: "save-done",
        savedAt: new Date().toLocaleTimeString(),
        savedDoc: docToSave,
      });
      toast.dismiss(SAVE_FAILED_TOAST);

      // Keep template_id in step with the design actually in the document. Runs only when it
      // changed (including an undone switch), through the server fn that checks Premium access.
      const templateId = docToSave.settings?.templateId;
      if (templateId && templateId !== syncedTemplateRef.current) {
        try {
          await selectInvitationTemplate({ data: { templateId, site } });
          syncedTemplateRef.current = templateId;
          // Not the builder's own account query: refetching that reloads the document.
          void queryClient.invalidateQueries({ queryKey: ["invitation-account"] });
        } catch (err) {
          console.error("Couldn't record the design change; will retry on next save:", err);
        }
      }
    } catch (err) {
      console.error("Save failed:", err);
      dispatch({ type: "save-done", savedAt: "Save failed" });
      // One toast, updated in place: autosave retries every few seconds and must not stack them.
      toast.error(
        err instanceof Error && err.message ? err.message : "Couldn't save your changes.",
        { id: SAVE_FAILED_TOAST, description: "Your edits are kept here and we'll keep retrying." },
      );
    }
  }, [applyTemplate, invitationId, site, isPro, queryClient]);

  // Flush unsaved edits when the builder goes away — the back arrow, a sidebar link, switching
  // Website 1/2, or closing the tab — instead of waiting up to AUTOSAVE_MS. Sends the latest doc
  // directly so it also covers edits made while an earlier save is still in flight.
  React.useEffect(() => {
    const flush = () => {
      const s = stateRef.current;
      if (s.status !== "ready" || !s.dirty) return;
      const pTplId = new URLSearchParams(window.location.search).get("previewTemplate");
      if (pTplId) return; // preview edits are not saved implicitly (see saveNow)
      void updateBuilderDocument({ data: { doc: s.doc, invitationId, site } }).catch(() => {});
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!stateRef.current.dirty) return;
      flush();
      // Standard unsaved-changes guard; the browser shows its own "leave site?" prompt.
      e.preventDefault();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onHide);
      flush(); // unmount: in-app navigation away from the builder
    };
  }, [invitationId, site]);

  // Autosave when dirty
  React.useEffect(() => {
    const id = setInterval(() => {
      if (stateRef.current.dirty && !stateRef.current.saving) {
        void saveNow();
      }
    }, AUTOSAVE_MS);
    return () => clearInterval(id);
  }, [saveNow]);

  // Keyboard shortcuts
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const target = e.target as HTMLElement;
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable;
      if (e.key.toLowerCase() === "z" && !inField) {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
      }
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveNow]);

  const selected = state.doc.sections.find((s) => s.id === state.selectedId) ?? null;
  const eventType =
    (account as { event_type?: string | null } | undefined)?.event_type ?? undefined;

  const value = React.useMemo<BuilderApi>(
    () => ({
      state,
      dispatch,
      selected,
      saveNow,
      applyTemplate,
      site,
      hasSecondSite,
      isPro,
      templates: catalog.templates,
      findTemplate: catalog.find,
      eventType,
    }),
    [state, selected, saveNow, applyTemplate, site, hasSecondSite, isPro, catalog, eventType],
  );

  return <BuilderContext.Provider value={value}>{children}</BuilderContext.Provider>;
}
