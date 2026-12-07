/**
 * One species fullscreen, addressed by GBIF species key: /mapping/6CX6F. The
 * occurrence map and record list, and beside them the species' other tabs
 * (`?tab=literature`), each loaded when opened.
 *
 * It exists to be linked and shared, and to load quickly — the dashboard's own
 * queries (species lists, taxa summaries, country stats) aren't run at all
 * here. The species is resolved server-side in the same request that renders
 * the page, so the only thing the browser waits on is GBIF itself.
 */
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getSpeciesByGbifKey } from "@/lib/data/species-duckdb";
import FullscreenSpecies from "./FullscreenSpecies";
import MapPageHeader from "@/components/mapping/MapPageHeader";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const { key } = await params;
  const species = await getSpeciesByGbifKey(key).catch(() => null);
  return {
    title: species ? `${species.scientific_name} — GBIF occurrences` : "GBIF occurrences",
    description: species
      ? `GBIF occurrence records for ${species.scientific_name}, with the locality detail behind each one.`
      : undefined,
  };
}

export default async function OccurrencesPage({ params, searchParams }: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ tab?: string; ui?: string }>;
}) {
  const { key } = await params;
  const { tab, ui } = await searchParams;
  const species = await getSpeciesByGbifKey(key);
  if (!species) notFound();

  return (
    <div className="h-screen flex flex-col bg-white dark:bg-zinc-900">
      <MapPageHeader
        title={species.scientific_name}
        subtitle={species.common_name}
        italicTitle
      />
      <div className="flex-1 min-h-0">
        <FullscreenSpecies species={species} initialTab={tab ?? null} panes={ui === "panes"} />
      </div>
    </div>
  );
}
