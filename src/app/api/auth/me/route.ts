import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { GymRepository } from "@/lib/repository";
import { getSession } from "@/lib/session";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  const repo = new GymRepository(await getDb());
  const branches = await repo.listBranches();
  return NextResponse.json({ user: session, branches });
}
