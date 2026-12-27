import type { Metadata } from "next";
import { resolveDate } from "@/features/diary/day-screen";
import { FoodsView } from "@/features/foods/foods-view";
import { todayInBangkok } from "@/lib/diary/date";
import { listFoods } from "@/lib/foods/repository";
import { requireUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Foods" };
export const dynamic = "force-dynamic";

export default async function FoodsPage(props: PageProps<"/foods">) {
  const { supabase, userId } = await requireUser();
  const date = resolveDate((await props.searchParams).date, todayInBangkok());
  const foods = await listFoods(supabase, userId);
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Foods</h1>
        </div>
      </header>
      <FoodsView foods={foods} date={date} />
    </>
  );
}
