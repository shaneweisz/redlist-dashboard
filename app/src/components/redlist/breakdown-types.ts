/**
 * The per-species detail the CoL breakdown carries beside its counts: what the
 * taxa table's "# Described Species" popover and its species list explain.
 */

// See src/lib/data/col-breakdown.ts's classifyNoMatch for what each reason means.
// Modular/additive on top of colBreakdown[].noMatchIds — safe to drop independently
// of the count-only CoL Match / No CoL Match mechanism it rides alongside.
export type NoMatchDetail = { id: number; name: string; reason: string; detail?: string; detailId?: number; detailColId?: string; colId?: string; colName?: string; colGroup?: string };

// See the sync's col_split_candidates model (scripts/sync/dbt/models/precomputed/) for the mechanism and its
// caveats — a name-pattern heuristic (former-subspecies synonym → promoted species),
// not a confirmed taxonomic changelog, so it's worded as "likely" rather than stated
// as fact. Modular/additive on top of colBreakdown[].splitDetails — keyed by col_id
// since Not Evaluated species have no sis_taxon_id.
export type SplitDetail = { colId: string; parentId: number; parentName: string; parentCategory: string };

// The second Not-Evaluated explanation: CoL files an IUCN-ASSESSED name among
// this species' synonyms, so the taxon IS assessed — under a name CoL doesn't
// accept. See the sync's col_synonym_assessed model (scripts/sync/dbt/models/precomputed/). Keyed by col_id and
// droppable, exactly like SplitDetail.
export type NeSynonymDetail = { colId: string; assessedId: number; assessedName: string; assessedCategory: string };
