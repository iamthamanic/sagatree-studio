/**
 * ExplainedSelectItem — dropdown row with a short explanation under the label.
 * Location: src/shared/ui/explained-select-item.tsx
 *
 * The hint stays visible in the open menu and is also the native tooltip.
 */
import { SelectItem, SelectItemText } from './select';

type ExplainedSelectItemProps = {
  value: string;
  label: string;
  hint: string;
  marked?: boolean;
};

export function ExplainedSelectItem({
  value,
  label,
  hint,
  marked = false,
}: ExplainedSelectItemProps) {
  return (
    <SelectItem value={value} title={hint} className="items-start py-2">
      <SelectItemText>
        <span className="flex min-w-0 flex-col items-start gap-0.5 text-left">
          <span>{marked ? `${label} ✓` : label}</span>
          <span className="text-xs font-normal whitespace-normal text-muted-foreground">
            {hint}
          </span>
        </span>
      </SelectItemText>
    </SelectItem>
  );
}
