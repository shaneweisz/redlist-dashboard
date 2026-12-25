import { NextRequest, NextResponse } from "next/server";
import { CACHE_1D } from "@/lib/cache-headers";
import { apiError, parseId } from "@/lib/api-response";
import { readAssessment } from "@/lib/redlist/assessment-store";

/**
 * One assessment, as stored for the release (lib/redlist/assessment-store.ts).
 * It does not change until the next release, which is a new deployment, so the
 * edge keeps it for a day.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const assessmentId = parseId(id);
  if (assessmentId == null) {
    return NextResponse.json({ error: "Invalid assessment ID" }, { status: 400 });
  }

  try {
    const assessment = await readAssessment(assessmentId);
    if (!assessment) {
      return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
    }
    return NextResponse.json(assessment, { headers: CACHE_1D });
  } catch (error) {
    return apiError("assessment", error, { message: "Could not load the assessment" });
  }
}
