import { NextResponse } from "next/server";
import { isValidDateKey } from "@/lib/diary/date";
import { entriesToCsv, entriesToJson } from "@/lib/diary/export";
import type { EntryRow } from "@/lib/diary/repository";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Owner-scoped diary export. `?date=YYYY-MM-DD` exports one day;
 * `?all=1` exports every entry. RLS plus the explicit owner filter keep it
 * private; signed-out callers get 401.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const format = params.get("format") === "json" ? "json" : "csv";
  const date = params.get("date");
  const all = params.get("all") === "1";
  if (!all && (!date || !isValidDateKey(date))) {
    return NextResponse.json(
      { error: "Provide ?date=YYYY-MM-DD or ?all=1." },
      { status: 400 },
    );
  }

  const entries: EntryRow[] = [];
  let afterId: string | undefined;
  // Use the unique entry ID as the cursor, so tied timestamps and deletions
  // between pages cannot move rows across an offset boundary.
  for (;;) {
    let query = user.supabase
      .from("diary_entries")
      .select("*")
      .eq("owner_id", user.userId)
      .order("id")
      .limit(500);
    if (!all && date) query = query.eq("day", date);
    if (afterId) query = query.gt("id", afterId);
    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        { error: "Could not export diary entries." },
        { status: 500 },
      );
    }
    const last = data.at(-1);
    if (!last) break;
    entries.push(...data);
    afterId = last.id;
  }

  entries.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
  const body =
    format === "json" ? entriesToJson(entries) : entriesToCsv(entries);
  const name = `bitelog-${all ? "all" : date}.${format}`;
  return new NextResponse(body, {
    headers: {
      "content-type":
        format === "json"
          ? "application/json; charset=utf-8"
          : "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
