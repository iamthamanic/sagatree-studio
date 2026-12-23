/**
 * HumanLiveActMeshVariantSelect — SagaTree Human vs Golden Reference VRM vs Canonical candidate.
 * Location: src/app/character/avatar/HumanLiveActMeshVariantSelect.tsx
 *
 * Diagnostic comparison candidates are hidden unless dev avatar tools are explicitly enabled
 * (`import.meta.env.DEV` + `?devAvatarTools=1`). When only `SagaTree Human` is available the
 * entire control stays hidden so end users never see gitignored local dev meshes.
 */

import {
  listLiveActHumanMeshVariantOptions,
  type LiveActHumanMeshVariantId,
} from '../../../domains/character/avatar';
import { Label } from '../../../shared/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select';
import { isAvatarDevToolsEnabled } from './avatar-dev-tools-flag';

interface HumanLiveActMeshVariantSelectProps {
  value: LiveActHumanMeshVariantId;
  onChange: (next: LiveActHumanMeshVariantId) => void;
  disabled?: boolean;
  devToolsEnabled?: boolean;
}

export function HumanLiveActMeshVariantSelect({
  value,
  onChange,
  disabled = false,
  devToolsEnabled,
}: HumanLiveActMeshVariantSelectProps) {
  const showDevVariants = devToolsEnabled ?? isAvatarDevToolsEnabled();
  const options = listLiveActHumanMeshVariantOptions();
  const visibleOptions = showDevVariants
    ? options
    : options.filter((option) => option.id === 'sagatree-human');

  if (visibleOptions.length <= 1) {
    return null;
  }

  const effectiveValue = visibleOptions.some((option) => option.id === value)
    ? value
    : visibleOptions[0].id;
  const selected = visibleOptions.find((option) => option.id === effectiveValue);

  return (
    <div className="space-y-1.5" data-testid="human-liveact-mesh-variant">
      <Label className="text-xs font-medium text-foreground" htmlFor="human-mesh-variant">
        Mensch — Mesh-Vorlage
      </Label>
      <Select
        value={effectiveValue}
        onValueChange={(next) => onChange(next as LiveActHumanMeshVariantId)}
        disabled={disabled}
      >
        <SelectTrigger
          id="human-mesh-variant"
          className="w-full"
          data-testid="human-liveact-mesh-variant-select"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {visibleOptions.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.labelDe}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selected?.hintDe ? (
        <p className="text-xs text-muted-foreground" data-testid="human-liveact-mesh-variant-hint">
          {selected.hintDe}
        </p>
      ) : null}
    </div>
  );
}
