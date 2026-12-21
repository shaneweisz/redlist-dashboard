"use client";

import { createContext, useContext } from "react";
import type { Brand } from "../config/brand";

const BrandContext = createContext<Brand>({
  title: "Dash for Life",
  subtitle: "A Dashboard for Assessment Triage for the IUCN Red List of Threatened Species",
  description: "A dashboard for IUCN Red List assessment triage",
  showGlobe: true,
});

export function BrandProvider({
  brand,
  children,
}: {
  brand: Brand;
  children: React.ReactNode;
}) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

export function useBrand(): Brand {
  return useContext(BrandContext);
}
