import type { NodeSummary } from "@/lib/data/species-store";

/**
 * One pre-built tree file (scripts/build/build-tree-children.ts): every expandable node under
 * a dynamic drilldown root → the children /api/redlist/taxa-subgroups returns for it
 * when unscoped.
 */
export interface TreeChildrenFile {
  v: 1;
  /** Sync timestamp the file was built from (= latest-sync.txt). */
  sync: string;
  root: string;
  /** The realm the counts are under (?systems=<realm> alone), or absent: unscoped. */
  realm?: string;
  children: Record<string, NodeSummary[]>;
}

/**
 * Inside public/prebuilt/<sync>/: `tree/<root>.json.br`, and under one realm
 * `tree/<root>.<realm>.json.br` (served brotli via next.config).
 */
export const treeChildrenFileName = (root: string, realm?: string) => realm ? `${root}.${realm}.json.br` : `${root}.json.br`;
