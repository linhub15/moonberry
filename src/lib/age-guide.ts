import { ageUnits } from "./child";
import { duration, weightGrams, type CareEvent } from "./events";
import type { insights } from "./insights";
import { localDate } from "./time";

const feeding = "https://www.healthyparentshealthychildren.ca/im-a-parent/feeding-your-baby/";
export const sources = {
  Breastfeeding: feeding + "breastfeeding-basics/",
  Formula: feeding + "formula-feeding-your-baby/",
  "Alberta Health Services":
    "https://www.albertahealthservices.ca/assets/info/nutrition/if-nfs-nutrition-at-a-glance-birth-to-six-years.pdf#page=2",
  "Canadian Paediatric Society":
    "https://cps.ca/en/documents/position/facilitating-discharge-from-hospital-of-the-healthy-term-infant",
  "Mayo Clinic":
    "https://www.mayoclinic.org/healthy-lifestyle/infant-and-toddler-health/expert-answers/infant-growth/faq-20058037",
  "Canadian 24-Hour Guidelines":
    "https://csepguidelines.ca/wp-content/uploads/2026/07/24HRGuidelines_EarlyYears_2017.pdf#page=2",
  "Cleveland Clinic": "https://health.clevelandclinic.org/wake-windows-by-age",
};

export const birthTag = "birth-weight";

type Topic = {
  kind: "food" | "diaper" | "sleep" | "weight";
  title: string;
  logged: string;
  facts: string;
  review?: string;
  firstWeek?: boolean;
  refs: (keyof typeof sources)[];
};
type WindowStats = ReturnType<typeof insights>["last24"];
// Minimums per 24h from birth. Formula stool counts become averages on day 7.
export const firstWeek = [
  { day: 1, wet: 1, breast: 1, formula: "1+" },
  { day: 2, wet: 2, breast: 1, formula: "1+" },
  { day: 3, wet: 3, breast: 3, formula: "1+" },
  { day: 4, wet: 4, breast: 4, formula: "1+" },
  { day: 5, wet: 4, breast: 4, formula: "1+" },
  { day: 6, wet: 6, breast: 4, formula: "1+" },
  { day: 7, wet: 6, breast: 4, formula: "2-3 avg" },
];
const hour = 3600000;

function formulaRange(days: number, months: number) {
  if (days < 7) return null;
  if (days < 21) return { min: 6, max: 10, low: 60, high: 90 };
  if (months < 2) return { min: 5, max: 8, low: 90, high: 150 };
  if (months < 6) return { min: 5, max: 7, low: 120, high: 180 };
  if (months < 9) return { min: 4, max: 5, low: 120, high: 240 };
  return null;
}

function wakeWindow(months: number) {
  if (months < 1) return "30-60 min";
  if (months < 3) return "1-2 h";
  if (months < 5) return "1 h 15 min to 2 h 30 min";
  if (months < 7) return "2-4 h";
  if (months < 10) return "2 h 30 min to 4 h 30 min";
  return "3-6 h";
}

// Use the same rolling window as Home. History before it only establishes
// that tracking has started. It cannot prove that the log is complete.
export function ageGuide(
  birthdate: string | null,
  zone: string,
  events: CareEvent[],
  w: WindowStats,
) {
  const date = (ms: number) => localDate(ms, zone).format("YYYY-MM-DD");
  const age = ageUnits(birthdate, date(w.to));
  const topics: Topic[] = [];
  if (!age || !birthdate || age.months >= 36) return topics;
  const { days, months } = age;
  const history = events.filter((e) => !e.deleted && e.start <= w.to);
  const isMilk = (e: CareEvent) => e.kind === "food" && e.foodType !== "solids";
  const tracked = (kind: CareEvent["kind"]) =>
    !w.partial &&
    history.some((e) => e.kind === kind && e.start <= w.from && (kind !== "food" || isMilk(e)));
  const milk = history.filter((e) => isMilk(e) && e.start >= w.from);
  const count = milk.length;
  const breast =
    count > 0 && milk.every((e) => e.foodType === "breast" || e.foodType === "nursing");
  const formula = count > 0 && milk.every((e) => e.foodType === "formula");
  const range = formulaRange(days, months);
  const average = formula && milk.every((e) => e.amount !== null) ? w.formula / count : null;
  if (months < 12) {
    const nursing =
      months < 2
        ? "Breastfed newborns usually need at least 8 feeds per 24h after the first day. "
        : "";
    const bottle = range
      ? `Formula only, about ${range.min}-${range.max} feeds per 24h, ${range.low}-${range.high} mL each. `
      : "";
    const minimum = breast && months < 2 ? 8 : formula ? (range?.min ?? (days < 7 ? 6 : 1)) : 1;
    const lowCount = count < minimum;
    const lowVolume = average !== null && range && average < range.low;
    topics.push({
      kind: "food",
      title: "Milk feeds",
      logged: `${count} logged` + (average === null ? "" : ` · ${Math.round(average)} mL/feed`),
      facts:
        (days < 7
          ? "At least 5 feeds in the first 24h. After that, about 6-8 per day for formula in week one. "
          : "") +
        nursing +
        bottle +
        "Follow hunger and fullness cues. Milk volume alone cannot show if intake is enough.",
      review:
        tracked("food") && days >= 2 && (lowCount || lowVolume)
          ? count === 0
            ? "No milk feeds logged. If your baby is not feeding, seek help now."
            : `If these are all the feeds and your baby only gets ${formula ? "formula" : "breast milk"}, ${lowCount ? "the count" : "the average volume"} is below the guide. Check with your care team.`
          : undefined,
      refs: ["Breastfeeding", "Formula"],
    });
    // Day of life changes at the birth hour, which is unknown. Show the
    // full chart and compare only against the earliest possible day.
    // The preceding 24h could have started almost two calendar days ago.
    const early = days < 7;
    const earliest = firstWeek[Math.max(0, days - 2)];
    const lowWet = months < 6 && w.pee < (earliest?.wet ?? 6);
    const lowPoo = days < 28 && ((breast && w.poo < (earliest?.breast ?? 4)) || w.poo === 0);
    const checks = [];
    if (lowWet) checks.push("wet");
    if (lowPoo) checks.push("dirty");
    topics.push({
      kind: "diaper",
      title: "Diapers",
      logged: `${w.pee} pee · ${w.poo} poo`,
      firstWeek: early,
      facts: early
        ? "Count each day from the birth hour. The log rolls over 24 hours, so it may span two rows. From day 4, look for heavy wet diapers."
        : (months < 6
            ? "Look for at least 6 heavy wet diapers per 24h. "
            : "Watch for fewer wet diapers than usual. ") +
          (days < 28
            ? "Through week 4, expect at least 4 poos daily if breastfed. Formula-fed babies average 2-3 daily."
            : "After 4 weeks, poo frequency varies. Watch for hard or painful stools."),
      review:
        days >= 2 && tracked("diaper") && checks.length
          ? `Check for missed ${checks.join(" and ")} diapers. If complete, ask your care team or Alberta 811 about the count for your feeding method.`
          : undefined,
      refs: ["Breastfeeding", "Formula", "Alberta Health Services"],
    });
    const weights = history.filter((e) => e.kind === "weight").sort((a, b) => b.start - a.start);
    const [latest, prior] = weights;
    const marked = weights.filter((e) => e.tags.includes(birthTag) && date(e.start) === birthdate);
    const baseline = marked.length === 1 ? marked[0] : undefined;
    const measuredAge = latest ? ageUnits(birthdate, date(latest.start))?.days : undefined;
    let logged = latest
      ? `${weightGrams(latest) / 1000} kg · ${localDate(latest.start, zone).format("MMM D")}`
      : "No weight logged";
    let review;
    if (latest && baseline && latest.start > baseline.start && measuredAge !== undefined) {
      const change = weightGrams(latest) - weightGrams(baseline);
      const percent = (100 * change) / weightGrams(baseline);
      logged += ` · ${percent > 0 ? "+" : ""}${percent.toFixed(1)}% from birth`;
      if (days - measuredAge <= 7 && (percent <= -10 || (measuredAge >= 14 && change < 0)))
        review =
          "This measurement was " +
          (percent <= -10
            ? "at least 10% below birth weight."
            : "still below birth weight at two weeks or later.") +
          " Contact your care team promptly for a feeding and weight assessment.";
    }
    if (
      !review &&
      prior &&
      measuredAge !== undefined &&
      days - measuredAge <= 7 &&
      measuredAge >= 14 &&
      latest.start > prior.start &&
      weightGrams(latest) < weightGrams(prior)
    )
      review =
        "Weight fell since the previous entry. Check the measurements and discuss any loss with your care team.";
    topics.push({
      kind: "weight",
      title: "Growth",
      logged,
      review,
      facts:
        (days < 28
          ? "Some loss is common in the first days. Babies usually regain birth weight by 2 weeks. Loss near 10% needs prompt assessment. " +
            (!baseline ? "Mark one weight on the birthdate as birth weight to compare. " : "")
          : "") +
        (days < 14
          ? ""
          : `Typical gains ${months < 4 ? "in the first months are around 28 g/day" : months < 6 ? "around 4 months are about 20 g/day" : "around 6 months can be 10 g/day or less"}. Look at the growth curve over time.`),
      refs: ["Alberta Health Services", "Canadian Paediatric Society", "Mayo Clinic"],
    });
  }
  const [min, max] = months < 4 ? [14, 17] : months < 12 ? [12, 16] : [11, 14];
  const uncertain = w.incomplete || w.estimated;
  topics.push({
    kind: "sleep",
    title: "Sleep",
    logged:
      duration(w.sleep) +
      (uncertain
        ? " · incomplete or estimated"
        : w.ongoing
          ? " · includes current sleep"
          : " logged"),
    facts:
      `${min}-${max} hours per 24h including naps.` +
      (months < 12
        ? ` Awake stretches are roughly ${wakeWindow(months)}. Follow sleepy cues instead of a timer.`
        : ""),
    review:
      tracked("sleep") && !uncertain && !w.ongoing && (w.sleep < min * hour || w.sleep > max * hour)
        ? "Logged sleep is outside the range. Check nap and wake times. Discuss persistent changes with your care team."
        : undefined,
    refs:
      months < 12
        ? ["Canadian 24-Hour Guidelines", "Cleveland Clinic"]
        : ["Canadian 24-Hour Guidelines"],
  });
  return topics;
}
