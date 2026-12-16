import { Button } from "@base-ui/react/button";
import { BookOpen } from "lucide-react";
import { useState } from "react";

import { firstWeek, sources, type ageGuide } from "#/lib/age-guide";
import { diaperTypes, feedTypes, homeLabels, trendLabels } from "#/lib/labels";

import { Sheet } from "./controls";

export function AgeGuide({
  topics,
  age,
  edit,
  partial,
}: {
  topics: ReturnType<typeof ageGuide>;
  age: string | null;
  edit: () => void;
  partial: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (age && !topics.length) return null;
  const reviews = topics.filter((t) => t.review);
  const infant =
    topics.some((t) => t.kind !== "sleep") ||
    topics.some((t) => t.refs.includes("Cleveland Clinic"));
  return (
    <>
      <Button className="guide-link" onClick={() => (age ? setOpen(true) : edit())}>
        <BookOpen size={18} /> {homeLabels.ageGuide}
        <span className={reviews.length ? "guide-review" : ""}>
          {!age
            ? "Set birthdate"
            : reviews.length
              ? "Check " + reviews.map((t) => t.title.toLowerCase()).join(", ")
              : age}
        </span>
      </Button>
      {open && (
        <Sheet title={homeLabels.ageGuide + " · " + age} close={() => setOpen(false)} dismissible>
          <p>
            {partial ? `${homeLabels.sinceBirth} · Partial day` : trendLabels.lastDay}. Missing
            entries can change these comparisons. General guidance for full-term babies. Follow your
            care team’s plan, especially after premature birth.
          </p>
          <div className="guide">
            {[...reviews, ...topics.filter((t) => !t.review)].map((t) => (
              <article key={t.kind}>
                <h3>{t.title}</h3>
                <strong>{t.logged}</strong>
                {t.review && <p className="guide-review">{t.review}</p>}
                <p>{t.facts}</p>
                {t.firstWeek && (
                  <table>
                    <thead>
                      <tr>
                        <th>Day</th>
                        <th>{diaperTypes.wet}</th>
                        <th>
                          {diaperTypes.dirty}
                          <br />
                          {feedTypes.breast}
                        </th>
                        <th>
                          {diaperTypes.dirty}
                          <br />
                          {feedTypes.formula}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {firstWeek.map((row) => (
                        <tr key={row.day}>
                          <th scope="row">{row.day}</th>
                          <td>{row.wet}+</td>
                          <td>{row.breast}+</td>
                          <td>{row.formula}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="guide-refs">
                  {t.refs.map((key) => (
                    <a key={key} href={sources[key]} target="_blank" rel="noreferrer">
                      {key}
                    </a>
                  ))}
                </div>
              </article>
            ))}
            {infant && (
              <aside>
                <h3>When to get help</h3>
                <p>
                  If feeds or diapers are below expectations, contact your care team or Alberta
                  Health Link at <a href="tel:811">811</a>. If your newborn won’t feed or won’t wake
                  on their own to feed, call now. Don’t wait for a full day of logs. Call 911 for
                  trouble breathing or a limp, unresponsive baby.
                </p>
                <div className="guide-refs">
                  <a
                    href="https://myhealth.alberta.ca/health/AfterCareInformation/pages/conditions.aspx?hwid=ad1673"
                    target="_blank"
                    rel="noreferrer"
                  >
                    MyHealth Alberta
                  </a>
                  <a
                    href="https://myhealth.alberta.ca/health/AfterCareInformation/pages/conditions.aspx?hwid=aco0315"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Emergency signs
                  </a>
                  <a
                    href="https://www.healthyparentshealthychildren.ca/im-pregnant/postpartum"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Healthy Parents Healthy Children
                  </a>
                </div>
              </aside>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
