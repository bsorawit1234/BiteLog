import type { DayView } from "@/lib/diary/repository";
import { progressPercent } from "@/lib/nutrition/calculate";
import { balanceLabel, formatNumber } from "@/lib/nutrition/format";

const MACROS = [
  { key: "proteinG", label: "Protein", color: "#c7e7a1" },
  { key: "carbsG", label: "Carbs", color: "#a4c5d8" },
  { key: "fatG", label: "Fat", color: "#dfbb8c" },
] as const;

/**
 * Calorie ring + macro bars. Consumed, target and remaining are rendered as
 * text beside the graphics (never colour alone); bars clamp at 100% while the
 * text shows the amount over.
 */
export function DayOverview({
  day,
}: {
  day: Pick<DayView, "targets" | "consumed" | "remaining">;
}) {
  const { targets, consumed, remaining } = day;
  const left = remaining ? remaining.kcal : null;
  const over = left !== null && left < 0;

  return (
    <div className="overview">
      <section className="panel energy" aria-labelledby="energy-title">
        <div className="panel-title">
          <h2 id="energy-title">Calories</h2>
        </div>
        <div className="energy-body">
          <div
            className={`gauge ${over ? "over" : ""}`.trim()}
            style={
              {
                "--progress": `${targets ? progressPercent(consumed.kcal, targets.kcal) : 0}%`,
              } as React.CSSProperties
            }
          >
            <div className="gauge-copy">
              <strong data-testid="kcal-remaining">
                {left === null ? "—" : formatNumber(Math.abs(left))}
              </strong>
              <small>
                {left === null
                  ? "Set a day type"
                  : over
                    ? "kcal over"
                    : "kcal remaining"}
              </small>
            </div>
          </div>
          <dl className="energy-stats">
            <div>
              <dt>Consumed</dt>
              <dd>
                {formatNumber(consumed.kcal)} <span>kcal</span>
              </dd>
            </div>
            <div>
              <dt>Daily target</dt>
              <dd>
                {targets ? (
                  <>
                    {formatNumber(targets.kcal)} <span>kcal</span>
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
        </div>
      </section>
      <section className="panel macro-panel" aria-labelledby="macro-title">
        <div className="panel-title">
          <h2 id="macro-title">Macros</h2>
        </div>
        <div className="macro-list">
          {MACROS.map(({ key, label, color }) => {
            const value = consumed[key];
            const target = targets ? targets[key] : null;
            const rest = remaining ? remaining[key] : null;
            return (
              <div className="macro" key={key}>
                <div className="macro-top">
                  <span>{label}</span>
                  <span>
                    {formatNumber(value)}
                    {target !== null ? ` / ${formatNumber(target)}` : ""} g
                  </span>
                </div>
                <div className="track" aria-hidden="true">
                  <span
                    style={
                      {
                        width: `${target !== null ? progressPercent(value, target) : 0}%`,
                        "--bar": color,
                      } as React.CSSProperties
                    }
                  />
                </div>
                <div className="macro-bottom">
                  <span className={rest !== null && rest < 0 ? "over" : ""}>
                    {rest === null ? "No target set" : balanceLabel(rest, "g")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
