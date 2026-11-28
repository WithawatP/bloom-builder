'use client';

import type { AdminPerson } from '@bloom-builder/shared';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type InputHTMLAttributes, useEffect, useId, useState } from 'react';
import { Select } from '@/components/ui/Dropdown';
import { cn } from '@/lib/cn';

/** Search box that reports what was typed after a short pause. */
export function SearchBox({
  value,
  onSearch,
  placeholder,
  label,
  className,
}: {
  value: string;
  onSearch: (text: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  // The URL changed from elsewhere (back button, a dashboard link): show it.
  if (value !== synced) {
    setSynced(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const id = setTimeout(() => onSearch(text.trim()), 300);
    return () => clearTimeout(id);
  }, [text, value, onSearch]);
  return (
    <label className={cn('relative block', className)}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        strokeWidth={1.8}
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        className="h-12 w-full rounded-field border border-line bg-cloud pr-4 pl-11 text-base text-ink placeholder:text-muted/80 focus-visible:border-olive"
      />
    </label>
  );
}

/** A labelled select for a filter bar (the shared Select, 44px). */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={id} className="text-xs text-muted">
        {label}
      </label>
      <Select id={id} size="sm" value={value} onChange={onChange} options={options} />
    </div>
  );
}

/** Colour dot of a flower, paper or ribbon (catalog data, not page design). */
export function Swatch({ color, className }: { color: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgba(74,50,38,0.15)]',
        className,
      )}
      style={{ backgroundColor: color ?? 'transparent' }}
    />
  );
}

/** On/off switch (role="switch"). */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex min-h-11 items-center gap-3 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {/* Track: an olive layer fades over the line colour; the knob slides with the spring. */}
      <span aria-hidden className="relative inline-block h-7 w-12 shrink-0 rounded-full bg-line">
        <span
          className={cn(
            'absolute inset-0 rounded-full bg-olive transition-opacity duration-(--motion-spring) ease-(--ease-out)',
            checked ? 'opacity-100' : 'opacity-0',
          )}
        />
        <span
          className={cn(
            'absolute top-1 left-1 size-5 rounded-full bg-cloud shadow-sm',
            'transition-[translate] duration-(--motion-spring) ease-(--ui-spring)',
            checked && 'translate-x-5',
          )}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

/** A person's name, or "deleted customer" once the account was deleted (its orders stay, M5.2). */
export function usePersonName(): (person: AdminPerson) => string {
  const t = useTranslations('Admin.common');
  return (person) => (person.deleted ? t('deletedCustomer') : person.name);
}

/** Baht input (forms take baht; the api stores satang). */
export function BahtInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted"
      >
        ฿
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        {...props}
        className={cn(
          'h-12 w-full rounded-field border border-line bg-cloud pr-4 pl-9 text-base text-ink tabular-nums focus-visible:border-olive aria-invalid:border-danger',
          props.className,
        )}
      />
    </div>
  );
}
