import { Button } from "@base-ui/react/button";
import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, Download, Plus } from "lucide-react";

import { navigation, settingsTitles } from "#/lib/labels";

import type { Member, SettingsPage } from "./family";

export function JournalHeader({
  member,
  child,
  age,
  select,
  setSettings,
  install,
}: {
  member: Member;
  child: Member["children"][number];
  age: string | null;
  select: (id: string) => void;
  setSettings: (page: SettingsPage) => void;
  install?: () => void;
}) {
  const author = member.label;
  return (
    <header className="mb-gutter flex min-h-20 items-center justify-between gap-inline border-b border-line phone:mb-stack phone:min-h-16.5 short:mb-2.5 short:min-h-14.5">
      <Menu.Root>
        <Menu.Trigger className="flex min-h-touch min-w-0 items-center gap-2.5 text-left phone:gap-inline">
          <span className="brand-mark narrow:hidden" aria-hidden="true" />
          <span className="grid min-w-0 gap-px leading-heading">
            <span className="truncate text-title font-emphasis tracking-[-0.6px] phone:text-heading">
              {child.name}
            </span>
            {age && <span className="text-meta font-body text-muted">{age} old</span>}
          </span>
          <ChevronDown className="text-muted" size={18} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="options child-menu" align="start" sideOffset={6}>
            <Menu.Popup aria-label={navigation.chooseChild}>
              <Menu.RadioGroup value={child.id} onValueChange={select}>
                {member.children.map((c) => (
                  <Menu.RadioItem key={c.id} value={c.id}>
                    {c.name}
                    <Menu.RadioItemIndicator>
                      <Check size={17} />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
              {(member.role === "owner" || member.role === "partner") && (
                <>
                  <Menu.Separator />
                  <Menu.Item onClick={() => setSettings("add")}>
                    <Plus size={18} />
                    {settingsTitles.add}
                  </Menu.Item>
                </>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <div className="flex items-center gap-5 phone:gap-0.5">
        {install && (
          <Button
            className="flex min-h-touch items-center gap-inline text-detail font-control whitespace-nowrap text-muted phone:w-touch phone:justify-center standalone:hidden"
            onClick={install}
            aria-label={navigation.installApp}
          >
            <Download size={18} />
            <span className="phone:hidden">{navigation.install}</span>
          </Button>
        )}
        <Button
          className="inline-grid size-10.5 shrink-0 place-items-center rounded-full bg-accent-soft font-control text-accent phone:size-touch phone:border-4 phone:border-canvas"
          onClick={() => setSettings("menu")}
          aria-label={settingsTitles.menu}
        >
          {author ? author.charAt(0).toUpperCase() : "?"}
        </Button>
      </div>
    </header>
  );
}
