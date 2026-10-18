"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { BuilderProvider, useBuilder } from "./use-builder";
import { Topbar } from "./topbar";
import { LeftSidebar } from "./left-sidebar";
import { Canvas } from "./canvas";
import { RightSidebar } from "./right-sidebar";

function BuilderLayout() {
  const { state } = useBuilder();

  if (state.status === "loading") {
    return (
      <div className="flex h-dvh items-center justify-center gap-3 text-sm text-white/50 bg-[#0a0a0b]">
        <Loader2 className="h-4 w-4 animate-spin text-rose-400" /> Opening your website builder…
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#0a0a0b]">
      <Topbar />
      <div className="flex min-h-0 flex-1">
        <LeftSidebar />
        <Canvas />
        <RightSidebar />
      </div>
    </div>
  );
}

/**
 * The full visual website builder.
 */
export function BuilderApp({
  invitationId,
  site = 1,
  hasSecondSite = false,
}: {
  invitationId: string;
  site?: 1 | 2;
  hasSecondSite?: boolean;
}) {
  return (
    <BuilderProvider invitationId={invitationId} site={site} hasSecondSite={hasSecondSite}>
      <BuilderLayout />
    </BuilderProvider>
  );
}
