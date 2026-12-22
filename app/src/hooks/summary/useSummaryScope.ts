import { useCallback, useRef } from "react";
import { summaryScope, type SummaryScopeInput } from "@/lib/summary/scope";

/**
 * The scope the table's numbers are narrowed to (lib/summary/scope.ts), and
 * the check a response makes before it is applied: is the scope it was asked
 * for still the one on screen?
 */
export function useSummaryScope(input: SummaryScopeInput) {
  const scope = summaryScope(input);
  // Kept in sync every render (plain assignment, not an effect — refs don't
  // need one, and an effect's position among the others would then matter) so
  // promise-chained fetches, which no effect cleanup cancels, can tell once
  // their response resolves whether the scope has moved on, and skip applying
  // a stale result.
  const scopeKeyRef = useRef(scope.scopeKey);
  scopeKeyRef.current = scope.scopeKey;
  const isCurrentScope = useCallback((requestScopeKey: string) => scopeKeyRef.current === requestScopeKey, []);
  return { ...scope, realmScope: input.realmScope, assessmentScope: input.assessmentScope, isCurrentScope };
}

export type SummaryScopeState = ReturnType<typeof useSummaryScope>;
