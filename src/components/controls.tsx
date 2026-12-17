import { Drawer } from "@base-ui/react/drawer";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";

import { navigation } from "#/lib/labels";

export function Sheet({
  title,
  close,
  dismissible = false,
  footer,
  children,
}: {
  title: ReactNode;
  close: () => void;
  dismissible?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Drawer.Root
      defaultOpen
      onOpenChangeComplete={(open) => {
        if (!open) close();
      }}
      disablePointerDismissal={!dismissible}
    >
      <Drawer.VirtualKeyboardProvider>
        <Drawer.Portal>
          <Drawer.Backdrop className="modal-backdrop" />
          <Drawer.Viewport className="modal-viewport">
            <Drawer.Popup className="sheet">
              <header className="sheet-header">
                <Drawer.Title>{title}</Drawer.Title>
                <Drawer.Close
                  className="close min-h-touch min-w-touch text-muted"
                  aria-label={navigation.close}
                  data-base-ui-swipe-ignore
                >
                  <X size={21} />
                </Drawer.Close>
              </header>
              <Drawer.Content className="sheet-body" data-base-ui-swipe-ignore>
                {children}
              </Drawer.Content>
              {footer && (
                <footer className="sheet-footer" data-base-ui-swipe-ignore>
                  {footer}
                </footer>
              )}
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.VirtualKeyboardProvider>
    </Drawer.Root>
  );
}

type DropdownItem = { value: string; label: string; icon?: ReactNode };

function itemLabel(item: DropdownItem) {
  return item.icon ? (
    <span className="flex items-center gap-inline">
      {item.icon}
      <span className="truncate">{item.label}</span>
    </span>
  ) : (
    item.label
  );
}

export function Dropdown({
  label,
  value,
  items,
  change,
}: {
  label: string;
  value: string;
  items: DropdownItem[];
  change: (value: string) => void;
}) {
  return (
    <Select.Root
      items={items}
      value={value}
      onValueChange={(v) => {
        if (v !== null) change(v);
      }}
    >
      <Select.Trigger aria-label={label} className="dropdown">
        <Select.Value>
          {(selected: string) => {
            const item = items.find((option) => option.value === selected);
            return item ? itemLabel(item) : selected;
          }}
        </Select.Value>
        <Select.Icon>
          <ChevronDown size={17} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="options" sideOffset={6} alignItemWithTrigger={false}>
          <Select.Popup>
            <Select.List>
              {items.map((item) => (
                <Select.Item key={item.value} value={item.value}>
                  <Select.ItemText>{itemLabel(item)}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check size={16} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

export const dropdownOptions = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
