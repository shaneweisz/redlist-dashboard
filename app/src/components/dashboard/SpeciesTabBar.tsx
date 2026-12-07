"use client";

import type { ReactNode } from "react";
import type { DetailTab } from "@/lib/dashboard/values";
import type { SpeciesTab } from "@/lib/dashboard/species-tabs";

/** A species' tabs as a strip; `children` sit at its right end. */
export function SpeciesTabBar({ tabs, active, onChange, children }: {
  tabs: SpeciesTab[];
  active: DetailTab;
  onChange: (tab: DetailTab) => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center border-b border-zinc-200 dark:border-zinc-700" onClick={(e) => e.stopPropagation()}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" onClick={() => onChange(tab.id)}
          className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${active === tab.id ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}>
          {/* A full name can cost a phone most of the tab strip on its own. */}
          {tab.short ? <><span className="sm:hidden">{tab.short}</span><span className="hidden sm:inline">{tab.label}</span></> : tab.label}
        </button>
      ))}
      {children}
    </div>
  );
}
