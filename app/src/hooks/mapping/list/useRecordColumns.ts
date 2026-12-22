"use client";

import { useMemo } from "react";
import { buildRecordColumns } from "@/components/mapping/list/columns";
import type { ColumnDef, RecordColumnsContext } from "@/components/mapping/list/types";

/**
 * The record list's columns, rebuilt when anything they read changes.
 *
 * Every field of the context is a dependency, taken from the context itself:
 * a field added to `RecordColumnsContext` cannot be left out of the list, and
 * a cell cannot go on drawing a value that has since changed. The fields are
 * all required for that reason, so the list is the same length every render.
 */
export function useRecordColumns(context: RecordColumnsContext): ColumnDef[] {
  // The list is the context's own values, which no lint rule can read off a literal.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
  return useMemo(() => buildRecordColumns(context), Object.values(context));
}
