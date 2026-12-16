import { weightGrams, type CareEvent } from "#/lib/events";
import { entryContent } from "#/lib/labels";
import { localDate } from "#/lib/time";

export function WeightTrend({ entries, zone }: { entries: CareEvent[]; zone: string }) {
  const first = entries[0],
    last = entries[entries.length - 1];
  if (!first || !last) return null;
  const values = entries.map(weightGrams);
  const min = Math.min(...values),
    max = Math.max(...values);
  const change = weightGrams(last) - weightGrams(first);
  const points = entries.map((e) => ({
    entry: e,
    x: 10 + (580 * (e.start - first.start)) / (last.start - first.start || 1),
    y: max === min ? 65 : 115 - (100 * (weightGrams(e) - min)) / (max - min),
  }));
  const date = (e: CareEvent) => localDate(e.start, zone).format("MMM D, YYYY");
  return (
    <section className="card trend">
      <h2>{entryContent.weight.label} over time</h2>
      <strong>{weightGrams(last) / 1000} kg</strong> · {date(last)}
      {entries.length === 1 ? (
        <p>Add another weight to see the change.</p>
      ) : (
        <>
          <p>
            {change > 0 ? "+" : ""}
            {change} g since {date(first)} · {entries.length} entries
          </p>
          <svg
            role="img"
            aria-label={`${entryContent.weight.label} from ${values[0]} to ${values.at(-1)} grams, range ${min} to ${max} grams`}
            viewBox="0 0 600 130"
          >
            <polyline
              points={points.map((p) => p.x + "," + p.y).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
            />
            {points.map((p) => (
              <circle key={p.entry.id} cx={p.x} cy={p.y} r="5" fill="currentColor">
                <title>
                  {date(p.entry)} · {weightGrams(p.entry)} g
                </title>
              </circle>
            ))}
          </svg>
          <div className="summary-title">
            <span>
              {date(first)} · {values[0]} g
            </span>
            <span>
              {date(last)} · {values.at(-1)} g
            </span>
          </div>
        </>
      )}
    </section>
  );
}
