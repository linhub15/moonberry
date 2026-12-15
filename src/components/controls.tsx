import { Dialog } from "@base-ui/react/dialog";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";

export function Sheet({
  title,
  close,
  dismissible = false,
  children,
}: {
  title: ReactNode;
  close: () => void;
  dismissible?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      defaultOpen
      onOpenChange={(open) => {
        if (!open) close();
      }}
      disablePointerDismissal={!dismissible}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="modal-backdrop" />
        <Dialog.Viewport className="modal-viewport">
          <Dialog.Popup className="sheet">
            <Dialog.Close className="close" aria-label="Close">
              <X />
            </Dialog.Close>
            <Dialog.Title>{title}</Dialog.Title>
            {children}
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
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
  items: { value: string; label: string }[];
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
        <Select.Value />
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
                  <Select.ItemText>{item.label}</Select.ItemText>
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
