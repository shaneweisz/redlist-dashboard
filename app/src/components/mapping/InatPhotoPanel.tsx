"use client";

import type { Dispatch, SetStateAction } from "react";
import { type InatObservation, InatPhotoWithPreview } from "@/components/InatPhotoCard";
import { ChartPager } from "@/components/redlist/chart-controls";

/**
 * The iNaturalist photos beside the map: a page of thumbnails, each
 * highlighting its record on the map when hovered, with a pager, a retry when
 * the fetch failed, and a slim rail to fold the grid down to.
 *
 * @param photosRail the placement offers the rail at all; photosAsRail says
 *   it is folded to it now.
 * @param fetchInatPhotos fetches a page, for the retry.
 */
export default function InatPhotoPanel({
  photosRail,
  photosAsRail,
  setPhotosOpen,
  inatPhotos,
  inatTotalCount,
  inatPage,
  setInatPage,
  inatPageSize,
  loadingInatPhotos,
  inatPhotosFailed,
  fetchInatPhotos,
  setHoveredObs,
}: {
  photosRail: boolean;
  photosAsRail: boolean;
  setPhotosOpen: Dispatch<SetStateAction<boolean>>;
  inatPhotos: InatObservation[];
  inatTotalCount: number;
  inatPage: number;
  setInatPage: Dispatch<SetStateAction<number>>;
  inatPageSize: number;
  loadingInatPhotos: boolean;
  inatPhotosFailed: boolean;
  fetchInatPhotos: (page: number, limit: number) => void;
  setHoveredObs: Dispatch<SetStateAction<InatObservation | null>>;
}) {
  return (
    <div className={`order-2 shrink-0 flex flex-col gap-2 sm:order-none ${photosAsRail ? "sm:w-9" : "sm:w-44"}`}>
      {/* The rail: the panel's name up its side, opening the grid. */}
      {photosAsRail && (inatPhotos.length > 0 || loadingInatPhotos || inatPhotosFailed) && (
        <button
          type="button"
          data-inat-rail
          aria-expanded={false}
          title="Show iNaturalist photos"
          onClick={() => setPhotosOpen(true)}
          className="flex-1 flex sm:flex-col items-center gap-2 px-2 py-2 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100"
        >
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
            <rect x="3" y="5" width="18" height="14" rx="2" strokeLinecap="round" strokeLinejoin="round" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16l5-5 4 4 3-3 6 6" />
          </svg>
          <span className="text-[11px] font-medium whitespace-nowrap sm:[writing-mode:vertical-rl] sm:rotate-180">
            iNaturalist photos{inatTotalCount > 0 ? ` · ${inatTotalCount.toLocaleString()}` : ""}
          </span>
        </button>
      )}
      {/* iNat photo grid — only shown when photos exist or loading */}
      {!photosAsRail && (inatPhotos.length > 0 || loadingInatPhotos || inatPhotosFailed) && (
        <div className="flex flex-col bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden relative z-10">
          {/* Header */}
          <div className="relative px-2 py-1.5 text-xs sm:text-[10px] font-medium text-zinc-500 dark:text-zinc-400 text-center border-b border-zinc-100 dark:border-zinc-800">
            iNaturalist Observations
            {photosRail && (
              <button
                type="button"
                aria-label="Hide iNaturalist photos"
                title="Hide iNaturalist photos"
                onClick={() => setPhotosOpen(false)}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
            )}
          </div>
          {inatPhotos.length > 0 ? (
            <>
              {/* Photos — 5-col x 2-row grid on mobile (full-width column there),
                  2-col x 5-row once the sidebar narrows to w-44 at sm+ */}
              <div className={`grid grid-cols-5 sm:grid-cols-2 gap-1 p-1.5 ${loadingInatPhotos ? "opacity-50" : ""}`}>
                {inatPhotos.slice(0, inatPageSize).map((obs, idx) => (
                  <div key={`${inatPage}-${idx}`} className="aspect-square">
                    <InatPhotoWithPreview
                      obs={obs}
                      idx={idx}
                      onHover={() => setHoveredObs(obs)}
                      onLeave={() => setHoveredObs(null)}
                    />
                  </div>
                ))}
              </div>
              {/* Pagination */}
              {inatTotalCount > inatPageSize && (
                <div className="flex items-center justify-center px-1.5 py-1 border-t border-zinc-100 dark:border-zinc-800">
                  <ChartPager
                    label={`${inatPage + 1}/${Math.ceil(inatTotalCount / inatPageSize)}`}
                    canPrev={inatPage > 0 && !loadingInatPhotos}
                    canNext={(inatPage + 1) * inatPageSize < inatTotalCount && !loadingInatPhotos}
                    onPrev={() => {
                      const newPage = inatPage - 1;
                      setInatPage(newPage);
                      fetchInatPhotos(newPage, inatPageSize);
                    }}
                    onNext={() => {
                      const newPage = inatPage + 1;
                      setInatPage(newPage);
                      fetchInatPhotos(newPage, inatPageSize);
                    }}
                  />
                </div>
              )}
            </>
          ) : inatPhotosFailed && !loadingInatPhotos ? (
            <div className="flex flex-col items-center gap-1.5 px-2 py-4 text-center text-xs sm:text-[10px] text-zinc-500 dark:text-zinc-400">
              <span>Couldn&apos;t load iNaturalist observations.</span>
              <button
                type="button"
                className="text-blue-600 dark:text-blue-400 hover:underline"
                onClick={() => fetchInatPhotos(inatPage, inatPageSize)}
              >
                Try again
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center py-6">
              <svg className="w-4 h-4 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
