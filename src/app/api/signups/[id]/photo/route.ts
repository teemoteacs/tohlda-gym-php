import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { apiFailure, requireSession } from "@/lib/http";
import { GymRepository } from "@/lib/repository";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  if (session instanceof NextResponse) return session;
  try {
    const id = Number((await context.params).id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
    const repo = new GymRepository(await getDb());
    const photo = await repo.getSignupPhoto(id, session.role === "admin" ? null : session.branchId);
    if (!photo) return NextResponse.json({ error: "No photo." }, { status: 404 });
    return new NextResponse(new Uint8Array(photo), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (err) {
    return apiFailure(err, "Could not load the photo.");
  }
}
