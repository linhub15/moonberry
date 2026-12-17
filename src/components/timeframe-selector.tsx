import { Button } from "@base-ui/react/button";

type RangeOption = { days: number; label: string; description: string };

export function TimeframeSelector<T extends RangeOption>({
  label,
  options,
  days,
  onChange,
}: {
  label: string;
  options: readonly T[];
  days: number;
  onChange: (option: T) => void;
}) {
  return (
    <div className="flex text-meta font-control text-muted" role="group" aria-label={label}>
      {options.map((option) => (
        <Button
          className="group grid min-h-touch min-w-touch flex-1 place-items-center"
          key={option.days}
          aria-pressed={days === option.days}
          title={option.description}
          onClick={() => onChange(option)}
        >
          <span className="grid min-h-7 w-full place-items-center rounded-pill text-center leading-none group-aria-pressed:bg-accent-soft group-aria-pressed:text-accent">
            {option.label}
          </span>
        </Button>
      ))}
    </div>
  );
}
