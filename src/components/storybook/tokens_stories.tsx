import type { Meta, StoryObj } from "@storybook/react-vite";

import { entryContent } from "../../lib/entry-content";
import { EntryIcon } from "../entry-icon";

const meta = {
  title: "Foundations/Design tokens",
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export default meta;

function Sample() {
  return (
    <section className="bg-canvas text-ink p-gutter grid gap-section content-start max-w-lg mx-auto">
      <header>
        <h2>Moonberry design tokens</h2>
        <p className="text-muted text-detail">Colors follow your device’s appearance.</p>
      </header>
      <div className="snapshot food">
        <span className="quick-icon">
          <EntryIcon kind="food" />
        </span>
        <span>
          <strong>{entryContent.food.label}</strong>
          <span>42m ago</span>
        </span>
        <span className="metric">
          <span>
            <span className="window-label">24h</span> 303 mL
          </span>
          <small>12 feeds · 12.6 mL/h</small>
        </span>
      </div>
      <div className="grid gap-inline">
        <h3>Typography</h3>
        <p className="font-body text-body">Body text</p>
        <p className="font-label text-label">Category label</p>
        <p className="font-control text-label text-accent">Control label</p>
        <p className="font-emphasis text-heading">Asleep for 1h 54m</p>
        <p className="font-body text-meta text-muted">Since 5:11 PM</p>
      </div>
      <div className="grid gap-inline">
        <h3>Color roles</h3>
        {["ink", "muted", "accent", "success", "warning", "danger"].map((role) => (
          <div key={role} className="flex items-center gap-inline text-detail">
            <span
              className="size-5 rounded-full"
              style={{ backgroundColor: `var(--color-${role})` }}
            />
            <code>--color-{role}</code>
          </div>
        ))}
      </div>
      <div className="grid gap-inline">
        <h3>Spacing</h3>
        {["tight", "compact", "inline", "stack", "gutter", "section", "touch"].map((role) => (
          <div key={role} className="flex gap-inline items-center justify-between text-detail">
            <code>--spacing-{role}</code>
            <span
              className="bg-accent rounded-pill h-2"
              style={{ width: `var(--spacing-${role})` }}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

export const Journal: StoryObj<typeof meta> = {
  render: Sample,
};
