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
  WEBSITE_TEMPLATES,
} from "@/lib/builder-types";
import { useQuery } from "@tanstack/react-query";
import { getBuilderDocument, updateBuilderDocument, getInvitationAccount } from "@/lib/invitation.functions";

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

type Action =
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
  | { type: "save-done"; savedAt: string }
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

function reducer(state: BuilderState, action: Action): BuilderState {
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
        dirty: false,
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
  useTemplate: (templateId: string) => Promise<void>;
}

const BuilderContext = React.createContext<BuilderApi | null>(null);

export function useBuilder(): BuilderApi {
  const ctx = React.useContext(BuilderContext);
  if (!ctx) throw new Error("useBuilder must be used inside <BuilderProvider>");
  return ctx;
}

const AUTOSAVE_MS = 3000; // Autosave faster for smoother UX

export function BuilderProvider({
  invitationId,
  children,
}: {
  invitationId: string;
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

  // Initial load
  React.useEffect(() => {
    if (accountLoading) return;

    let cancelled = false;
    getBuilderDocument({ data: invitationId })
      .then((res) => {
        if (cancelled) return;
        let baseDoc = (res || defaultDocument()) as BuilderDocument;

        // Heal baseDoc on the client-side using account columns
        if (account) {
          baseDoc.sections = (baseDoc.sections || []).map((sec: any) => {
            if (sec.type === "HERO") {
              const nameA = String(sec.data?.nameA || "").trim();
              const nameB = String(sec.data?.nameB || "").trim();
              const dateLabel = String(sec.data?.dateLabel || "").trim();
              const venueLine = String(sec.data?.venueLine || "").trim();

              if (!nameA || nameA === "Bride" || nameA === "Bride Name") {
                if (sec.data) sec.data.nameA = account.bride_name || "Bride";
              }
              if (!nameB || nameB === "Groom" || nameB === "Groom Name") {
                if (sec.data) sec.data.nameB = account.groom_name || "Groom";
              }
              if (!dateLabel || dateLabel === "Select Wedding Date" || dateLabel === "Friday, November 20, 2026") {
                let formattedDate = "Select Wedding Date";
                if (account.event_date) {
                  const parsed = new Date(account.event_date);
                  formattedDate = !isNaN(parsed.getTime())
                    ? parsed.toLocaleDateString(undefined, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })
                    : account.event_date;
                }
                if (sec.data) sec.data.dateLabel = formattedDate;
              }
              if (!venueLine || venueLine === "Enter Venue" || venueLine === "The Leela Palace, Bengaluru") {
                if (sec.data && account.venue_address) sec.data.venueLine = account.venue_address;
              }
            }
            if (sec.type === "COUNTDOWN") {
              const target = String(sec.data?.target || "").trim();
              if (!target && account.event_date) {
                if (sec.data) sec.data.target = account.event_date;
              }
            }
            if (sec.type === "COUPLE") {
              const people = sec.data?.people || [];
              if (people[0] && (people[0].name === "Bride" || !people[0].name)) {
                people[0].name = account.bride_name || "Bride";
              }
              if (people[1] && (people[1].name === "Groom" || !people[1].name)) {
                people[1].name = account.groom_name || "Groom";
              }
            }
            return sec;
          });
        }

        // Check for previewTemplate parameter in URL
        const params = new URLSearchParams(window.location.search);
        const pTplId = params.get("previewTemplate");
        if (pTplId) {
          const tpl = WEBSITE_TEMPLATES.find((t) => t.id === pTplId);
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
          baseDoc = applyTemplateToDocument(baseDoc, WEBSITE_TEMPLATES[0]!, account);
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
  }, [invitationId, account, accountLoading]);

  const stateRef = React.useRef(state);
  stateRef.current = state;

  const useTemplate = React.useCallback(async (templateId: string) => {
    const s = stateRef.current;
    const tpl = WEBSITE_TEMPLATES.find((t) => t.id === templateId);
    if (tpl) {
      const doc = applyTemplateToDocument(s.doc, tpl, account);
      dispatch({ type: "replace-doc", doc, keepHistory: true });
      return doc;
    }
    return null;
  }, [account]);

  const saveNow = React.useCallback(async () => {
    const s = stateRef.current;
    if (s.status !== "ready" || s.saving) return;

    let docToSave = s.doc;

    // Auto-confirm/use template if in preview mode when saving
    const params = new URLSearchParams(window.location.search);
    const pTplId = params.get("previewTemplate");
    if (pTplId) {
      const newDoc = await useTemplate(pTplId);
      if (newDoc) docToSave = newDoc;
      window.history.replaceState({}, "", window.location.pathname);
    }

    dispatch({ type: "save-start" });
    try {
      await updateBuilderDocument({ data: { doc: docToSave, invitationId } });
      dispatch({ type: "save-done", savedAt: new Date().toLocaleTimeString() });
    } catch (err) {
      console.error("Save failed:", err);
      dispatch({ type: "save-done", savedAt: "Save failed" });
    }
  }, [useTemplate, invitationId]);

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

  const value = React.useMemo<BuilderApi>(
    () => ({ state, dispatch, selected, saveNow, useTemplate }),
    [state, selected, saveNow, useTemplate],
  );

  return <BuilderContext.Provider value={value}>{children}</BuilderContext.Provider>;
}
