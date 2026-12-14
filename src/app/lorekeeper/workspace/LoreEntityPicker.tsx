/**
 * LoreEntityPicker — searchable source/target for relationships (articles + characters).
 * Location: src/app/lorekeeper/workspace/LoreEntityPicker.tsx
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlass, User, FileText } from '@phosphor-icons/react';
import { Input } from '../../../shared/ui/input';
import { cn } from '../../../shared/ui/utils';

export type LoreEntityRef = {
  kind: 'lore_article' | 'character';
  id: string;
  label: string;
};

export function LoreEntityPicker({
  label,
  value,
  options,
  onChange,
  placeholder = 'Suchen…',
}: {
  label: string;
  value: LoreEntityRef | null;
  options: LoreEntityRef[];
  onChange: (next: LoreEntityRef | null) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState(value?.label ?? '');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLLabelElement>(null);

  useEffect(() => {
    setQ(value?.label ?? '');
  }, [value?.id, value?.label]);

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return options.slice(0, 12);
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(needle) ||
          o.kind.toLowerCase().includes(needle) ||
          o.id.toLowerCase().includes(needle),
      )
      .slice(0, 12);
  }, [options, q]);

  return (
    <label className="lore-field lore-entity-picker" ref={rootRef}>
      <span>{label}</span>
      <div className="relative">
        <MagnifyingGlass
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          className="min-h-11 pl-9"
          value={q}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            if (value && e.target.value !== value.label) onChange(null);
          }}
          aria-autocomplete="list"
          aria-expanded={open}
        />
      </div>
      {open ? (
        <ul className="lore-entity-picker-menu" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">Keine Treffer</li>
          ) : (
            filtered.map((opt) => {
              const Icon = opt.kind === 'character' ? User : FileText;
              const active = value?.id === opt.id && value.kind === opt.kind;
              return (
                <li key={`${opt.kind}:${opt.id}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={cn(
                      'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm hover:bg-accent/40',
                      active && 'bg-primary/15 text-primary',
                    )}
                    onClick={() => {
                      onChange(opt);
                      setQ(opt.label);
                      setOpen(false);
                    }}
                  >
                    <Icon size={16} className="shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">
                      <span className="lore-vault-slash">/</span>
                      {opt.label}
                    </span>
                    <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">
                      {opt.kind === 'character' ? 'Charakter' : 'Artikel'}
                    </span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </label>
  );
}
