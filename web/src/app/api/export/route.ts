import { NextResponse } from "next/server";
import { isValidDateKey } from "@/lib/diary/date";
import { entriesToCsv, entriesToJson } from "@/lib/diary/export";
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

  let query = user.supabase
    .from("diary_entries")
    .select("*")
    .eq("owner_id", user.userId)
    .order("day", { ascending: true })
    .order("created_at", { ascending: true });
  if (!all && date) query = query.eq("day", date);
  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const body = format === "json" ? entriesToJson(data) : entriesToCsv(data);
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
