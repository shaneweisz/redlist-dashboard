"use client";

import React, { useState, useEffect } from "react";

// Debounced search input — manages own state for instant typing, debounces parent updates.
// Filters the currently-visible species table by name in place, composing with whatever
// pill filters are already active (e.g. Mammals + EN + Mexico, then narrow to "mouse") —
// distinct from the page header's SpeciesSearchBar, which navigates to a taxon/species
// instead of narrowing the current view. Placeholder text keeps the two from reading as
// duplicates of each other.
export function DebouncedSearchInput({
  onSearch,
  initialValue = "",
  placeholder = "Filter by name...",
  className,
}: {
  onSearch: (value: string) => void;
  initialValue?: string;
  placeholder?: string;
  className?: string;
}) {
  const [localValue, setLocalValue] = useState(initialValue);

  useEffect(() => {
    setLocalValue(initialValue);
  }, [initialValue]);

  useEffect(() => {
    const timer = setTimeout(() => {
      onSearch(localValue.toLowerCase());
    }, 200);
    return () => clearTimeout(timer);
  }, [localValue, onSearch]);

  return (
    <input
      type="text"
      value={localValue}
      onChange={(e) => setLocalValue(e.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
}
