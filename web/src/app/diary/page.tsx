import type { Metadata } from "next";
import { DayScreen } from "@/features/diary/day-screen";

export const metadata: Metadata = { title: "Diary" };
export const dynamic = "force-dynamic";

export default function DiaryPage(props: PageProps<"/diary">) {
  return (
    <DayScreen
      path="/diary"
      title="Diary"
      searchParams={props.searchParams}
      grouped
    />
  );
}
