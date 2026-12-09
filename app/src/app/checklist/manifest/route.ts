/**
 * GET /checklist/manifest?start=/checklist?... — the web app manifest that lets
 * a checklist be added to a phone's home screen.
 *
 * `start` is where the home-screen app opens: the page points it at the
 * checklist being looked at (see homeScreenHref), so the app opens straight
 * into it. Only a /checklist address is taken; anything else opens the list of
 * checklists.
 */
import { NextRequest, NextResponse } from "next/server";

export function GET(request: NextRequest) {
  const start = request.nextUrl.searchParams.get("start") ?? "";
  const startUrl = /^\/checklist(\?|$)/.test(start) ? start : "/checklist";
  return NextResponse.json(
    {
      name: "Species Checklist",
      short_name: "Checklist",
      description: "The species recorded around a place, to tick off as you see them.",
      start_url: startUrl,
      scope: "/checklist",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#ffffff",
      icons: [
        { src: "/checklist-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any maskable" },
        { src: "/checklist-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
