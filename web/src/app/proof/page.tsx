import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MealReview } from "@/features/proof/meal-review";
import { liveProofConfigured } from "@/lib/ai/provider";
import { FIXTURE_FOODS } from "@/lib/nutrition/fixtures";

export const metadata: Metadata = {
  title: "Meal analysis PoC · BiteLog",
  description:
    "Phase 0 proof of concept: extract editable food candidates from meal text or photos.",
};

// The AI-configuration banner must reflect the runtime environment, not the
// build environment.
export const dynamic = "force-dynamic";

export default function ProofPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const aiConfigured = liveProofConfigured();
  return (
    <main className="main" id="content" style={{ maxWidth: 760 }}>
      <header className="page-head has-date">
        <div>
          <h1>Meal analysis</h1>
          <span className="date-line">
            Phase 0 proof of concept — local tool, separate from the tracker
          </span>
        </div>
      </header>
      <MealReview foods={FIXTURE_FOODS} aiConfigured={aiConfigured} />
    </main>
  );
}
