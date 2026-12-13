import type { Metadata } from "next";
import { DayScreen } from "@/features/diary/day-screen";

export const metadata: Metadata = { title: "Today" };
export const dynamic = "force-dynamic";

export default function TodayPage(props: PageProps<"/">) {
  return (
    <DayScreen
      path="/"
      title="Today"
      searchParams={props.searchParams}
      grouped={false}
    />
  );
}
