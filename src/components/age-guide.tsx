import { Button } from "@base-ui/react/button";
import { BookOpen } from "lucide-react";
import { useState, type ReactNode } from "react";

import { firstWeek, sources, type ageGuide } from "#/lib/age-guide";
import { diaperTypes, feedTypes, homeLabels, trendLabels } from "#/lib/labels";

import { Sheet } from "./controls";

const referenceStyle =
  "inline-flex min-h-9.5 items-center text-detail font-label text-accent underline underline-offset-3";

export function AgeGuide({
  topics,
  age,
  edit,
  partial,
  milestones,
}: {
  topics: ReturnType<typeof ageGuide>;
  age: string | null;
  edit: () => void;
  partial: boolean;
  milestones?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [showSkills, setShowSkills] = useState(false);
  if (age && !topics.length) return null;
  const reviews = topics.filter((t) => t.review);
  return (
    <>
      <Button
        className="mt-inline flex w-full items-center gap-inline px-inline py-stack text-label font-control whitespace-nowrap text-accent"
        onClick={() => (age ? setOpen(true) : edit())}
      >
        <BookOpen size={18} /> {homeLabels.ageGuide}
        <span
          className={
            reviews.length
              ? "ml-auto text-right text-detail font-control whitespace-normal text-warning"
              : "ml-auto text-right text-detail font-body whitespace-normal text-muted"
          }
        >
          {!age
            ? "Set birthdate"
            : reviews.length
              ? "Check " + reviews.map((t) => t.title.toLowerCase()).join(", ")
              : age}
        </span>
      </Button>
      {open && (
        <Sheet title={homeLabels.ageGuide + " · " + age} close={() => setOpen(false)} dismissible>
          {milestones && (
            <div className="choices mb-gutter" role="group" aria-label="Age guide section">
              <Button aria-pressed={!showSkills} onClick={() => setShowSkills(false)}>
                Daily care
              </Button>
              <Button aria-pressed={showSkills} onClick={() => setShowSkills(true)}>
                Milestones
              </Button>
            </div>
          )}
          {showSkills && milestones ? milestones : <DailyCare topics={topics} partial={partial} />}
        </Sheet>
      )}
    </>
  );
}

function DailyCare({ topics, partial }: { topics: ReturnType<typeof ageGuide>; partial: boolean }) {
  const reviews = topics.filter((t) => t.review);
  const infant =
    topics.some((t) => t.kind !== "sleep") ||
    topics.some((t) => t.refs.includes("Cleveland Clinic"));
  return (
    <>
      <p>
        {partial ? `${homeLabels.sinceBirth} · Partial day` : trendLabels.lastDay}. Missing entries
        can change these comparisons. General guidance for full-term babies. Follow your care team’s
        plan, especially after premature birth.
      </p>
      <div className="grid gap-stack text-label/normal">
        {[...reviews, ...topics.filter((t) => !t.review)].map((t) => (
          <article
            className="rounded-panel border border-line bg-surface px-gutter pt-gutter pb-inline"
            key={t.kind}
          >
            <h3 className="font-control">{t.title}</h3>
            <strong className="text-accent">{t.logged}</strong>
            {t.review && <p className="mt-compact font-control text-warning">{t.review}</p>}
            <p className="mt-compact">{t.facts}</p>
            {t.firstWeek && (
              <table className="guide-table my-stack w-full text-center text-detail">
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
            <div className="mt-1.25 flex flex-wrap gap-x-gutter">
              {t.refs.map((key) => (
                <a
                  className={referenceStyle}
                  key={key}
                  href={sources[key]}
                  target="_blank"
                  rel="noreferrer"
                >
                  {key}
                </a>
              ))}
            </div>
          </article>
        ))}
        {infant && (
          <aside className="rounded-panel border border-line bg-surface px-gutter pt-gutter pb-inline">
            <h3 className="font-control">When to get help</h3>
            <p className="mt-compact">
              If feeds or diapers are below expectations, contact your care team or Alberta Health
              Link at{" "}
              <a
                className="inline-flex items-center font-label text-accent underline underline-offset-3"
                href="tel:811"
              >
                811
              </a>
              . If your newborn won’t feed or won’t wake on their own to feed, call now. Don’t wait
              for a full day of logs. Call 911 for trouble breathing or a limp, unresponsive baby.
            </p>
            <div className="mt-1.25 flex flex-wrap gap-x-gutter">
              <a
                className={referenceStyle}
                href="https://myhealth.alberta.ca/health/AfterCareInformation/pages/conditions.aspx?hwid=ad1673"
                target="_blank"
                rel="noreferrer"
              >
                MyHealth Alberta
              </a>
              <a
                className={referenceStyle}
                href="https://myhealth.alberta.ca/health/AfterCareInformation/pages/conditions.aspx?hwid=aco0315"
                target="_blank"
                rel="noreferrer"
              >
                Emergency signs
              </a>
              <a
                className={referenceStyle}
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
    </>
  );
}
