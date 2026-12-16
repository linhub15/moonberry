import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown } from "lucide-react";
import moment from "moment-timezone";
import { useState } from "react";

import { familyLabels } from "#/lib/labels";
export function TimezoneField({
  value,
  change,
}: {
  value: string;
  change: (zone: string) => void;
}) {
  const [zones] = useState(() => {
    const names = Intl.supportedValuesOf?.("timeZone") ?? moment.tz.names();
    return [
      "",
      ...new Set([
        "UTC",
        ...names.filter((name) => moment.tz.zone(name)),
        ...(value ? [value] : []),
      ]),
    ];
  });
  const label = (name: string) =>
    name
      ? name.replaceAll("_", " ")
      : `Device (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
  return (
    <div className="grid min-w-0 gap-inline">
      <input type="hidden" name="timezone" value={value} />
      <Combobox.Root
        items={zones}
        value={value}
        onValueChange={(v) => change(v ?? "")}
        itemToStringLabel={label}
      >
        <Combobox.Label className="field-label m-0">{familyLabels.timeZone}</Combobox.Label>
        <Combobox.Trigger className="dropdown">
          <span>{label(value)}</span>
          <ChevronDown size={17} />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner
            className="options w-(--anchor-width) max-w-(--available-width) p-compact"
            sideOffset={5}
          >
            <Combobox.Popup>
              <Combobox.Input
                aria-label={familyLabels.findZone}
                placeholder={familyLabels.searchZone}
              />
              <Combobox.Empty>{familyLabels.noZone}</Combobox.Empty>
              <Combobox.List className="max-h-[min(265px,calc(var(--available-height)-64px))] p-0">
                {(name: string) => (
                  <Combobox.Item
                    className="px-2.5 text-label data-selected:font-control data-selected:text-accent"
                    key={name}
                    value={name}
                  >
                    {label(name)}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <small>Applies to your journal on all your devices.</small>
    </div>
  );
}
