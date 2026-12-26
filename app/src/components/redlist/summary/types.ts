import type { MouseEvent } from "react";
import type { LayoutMode } from "@/hooks/useFilterParams";
import type { SummaryLayout } from "@/lib/summary/layout";
import type { ColumnId, DescribedSource } from "@/lib/summary/types";

/** The table's form, as its rows read it: the layout, which columns show, and which list # Described reads. */
export type RowLayout = SummaryLayout & {
  isVisible: (col: ColumnId) => boolean;
  /** The sticky name column's padding: tighter in the scope views, to leave the bars more room. */
  taxonCellPad: string;
  describedSource: DescribedSource;
  /** The Specialist Groups as the page, every section open (SectionBar), not the breadcrumb's picker. */
  sscPage: boolean;
  /** There, how far down the window the column headings and the sections' stay in view; null where they scroll away. */
  headStuckAt: number | null;
  sectionStuckAt: number | null;
};

/** Where the page is, and how a row's click moves it. */
export interface SummaryNav {
  selectedTaxa: Set<string>;
  selectedSubgroups: Set<string>;
  /** The table is a picker: every taxon's row always shows. */
  fullTable: boolean;
  disableAllSpecies?: boolean;
  onToggleTaxon: (taxonId: string, event: MouseEvent) => void;
  onToggleSubgroup: (subgroupId: string) => void;
  onNavigateToSubgroup?: (taxonId: string, subgroupId: string) => void;
  /** The address onNavigateToSubgroup goes to, for a link that opens in a new tab too. */
  subgroupHref?: (taxonId: string, subgroupId: string) => string;
  onLayoutModeChange: (mode: LayoutMode) => void;
  onReselect?: () => void;
  onHoverTaxon?: (id: string | null) => void;
  /** A row was Cmd/Ctrl+clicked: keep every taxon's row up while the key is down. */
  holdMultiSelect: () => void;
}
