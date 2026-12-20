"use client";

import { createContext, useContext } from "react";
import type { Brand } from "../config/brand";

const BrandContext = createContext<Brand>({
  title: "Dash of Life",
  subtitle: "A Dashboard to Support IUCN Red List Assessments",
  description: "A dashboard to support IUCN Red List assessments",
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
