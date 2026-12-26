import Link from "next/link";
import type { Metadata } from "next";
import { BRAND } from "@/config/brand";

export const metadata: Metadata = {
  title: `Page not found · ${BRAND.title}`,
};

/** Any address with no page, and a /mapping/ link whose species isn't in the data. */
export default function NotFound() {
  return (
    <div className="max-w-xl mx-auto px-4 py-12">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">{BRAND.title}</p>

      <h1 className="mt-6 text-2xl font-semibold text-zinc-800 dark:text-zinc-100">
        This page could not be found
      </h1>

      <Link
        href="/"
        className="mt-6 inline-block text-sm text-zinc-600 dark:text-zinc-300 underline hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        Go to the dashboard
      </Link>
    </div>
  );
}
