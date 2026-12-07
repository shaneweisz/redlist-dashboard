import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // Everything that can need the session refreshed, which leaves out what never
  // reads it and is requested constantly: Next's own assets, images, the
  // prebuilt data files (static, from the CDN), and the PostHog and Sentry
  // pass-throughs (/ingest, /monitoring). Running there bought a Supabase
  // round trip per request for signed-in users and nothing else.
  matcher: ["/((?!_next/static|_next/image|prebuilt/|ingest/|monitoring|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
