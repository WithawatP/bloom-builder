'use client';

// The one dropdown of the whole site (M5.4 polish, DESIGN.md §6 forms / §8 motion): `Select` (a
// value from a list, WAI-ARIA "select-only combobox", here) and `Menu` (a button opening actions or
// links, WAI-ARIA "menu button", ./Menu.tsx — apart only so a form does not load the router) share
// this file's floating panel, placement and motion:
// - opening: the panel fades in and grows from the side of its button (transform-origin = the
//   button's centre, on the edge it opens from), its rows come in one after another;
// - closing: fades out and shrinks a little (--motion-exit), never a cut;
// - the row under the pointer or the keyboard has a cloud-2 highlight that slides between rows;
// - the panel never leaves the screen (8px margin) and opens upwards when there is more room above.
// Animations live in globals.css ("Pop-ups") and are transform/opacity only; under
// prefers-reduced-motion they are a short fade.
import { Check, ChevronDown } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { themeMotion } from '@bloom-builder/shared';
import { cn } from '@/lib/cn';
import { fieldClasses } from './Input';

// ── Shared: the floating panel ────────────────────────────────────────────────────────────────

/** Distance between the button and the panel, and the panel and the screen edge (px). */
const GAP = 6;
const EDGE = 8;
/** Typed letters within this many ms form one search ("ka" finds "Kanchanaburi"). */
const TYPEAHEAD_MS = 600;

type PopupState = 'closed' | 'open' | 'closing';

interface Placement {
  top: number;
  left: number;
  width?: number;
  maxHeight: number;
  side: 'bottom' | 'top';
  originX: number;
}

/**
 * Open/close state, placement under (or over) the trigger, outside clicks, following the page
 * when it scrolls, and the closing animation.
 */
export function usePopup({ matchWidth, align }: { matchWidth: boolean; align: 'start' | 'end' }) {
  const [state, setState] = useState<PopupState>('closed');
  const [placement, setPlacement] = useState<Placement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const rect = trigger.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = vw - EDGE * 2;
    const width = matchWidth ? Math.min(Math.max(rect.width, 180), maxWidth) : undefined;
    const panelWidth = Math.min(width ?? panel.offsetWidth, maxWidth);
    let left = align === 'start' ? rect.left : rect.right - panelWidth;
    left = Math.min(Math.max(left, EDGE), vw - EDGE - panelWidth);
    const below = vh - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const natural = panel.scrollHeight;
    const side = below >= Math.min(natural, 240) || below >= above ? 'bottom' : 'top';
    const maxHeight = Math.max(120, side === 'bottom' ? below : above);
    const height = Math.min(natural, maxHeight);
    setPlacement({
      top: side === 'bottom' ? rect.bottom + GAP : rect.top - GAP - height,
      left,
      width,
      maxHeight,
      side,
      originX: Math.min(Math.max(rect.left + rect.width / 2 - left, 0), panelWidth),
    });
  }, [matchWidth, align]);

  const open = useCallback(() => setState('open'), []);
  const close = useCallback((refocus: boolean) => {
    setState((s) => (s === 'open' ? 'closing' : s));
    if (refocus) triggerRef.current?.focus();
  }, []);

  // Placed before the first paint, so it opens in place.
  useLayoutEffect(() => {
    if (state === 'open') place();
  }, [state, place]);

  useEffect(() => {
    if (state !== 'open') return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setState('closing');
    }
    let frame = 0;
    const follow = (event: Event) => {
      // The list scrolling inside itself does not move it.
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [state, place]);

  // Unmount once the closing animation has played (the timer covers a missed animationend).
  useEffect(() => {
    if (state !== 'closing') return;
    const timer = window.setTimeout(() => setState('closed'), themeMotion.durationMs.exit + 60);
    return () => window.clearTimeout(timer);
  }, [state]);

  const onAnimationEnd = (event: { target: EventTarget; currentTarget: EventTarget }) => {
    if (event.target === event.currentTarget) setState((s) => (s === 'closing' ? 'closed' : s));
  };

  const panelStyle: CSSProperties = placement
    ? {
        position: 'fixed',
        top: placement.top,
        left: placement.left,
        width: placement.width,
        maxWidth: `calc(100vw - ${EDGE * 2}px)`,
        maxHeight: placement.maxHeight,
        transformOrigin: `${placement.originX}px ${placement.side === 'bottom' ? '0' : '100%'}`,
        ['--dropdown-from-y' as string]: placement.side === 'bottom' ? '-6px' : '6px',
      }
    : // Measured before the first paint (useLayoutEffect); never seen here. (Transparent, not
      // hidden: a menu may focus its first item in this very render.)
      { position: 'fixed', top: 0, left: 0, opacity: 0 };

  return {
    state,
    isOpen: state === 'open',
    mounted: state !== 'closed',
    open,
    close,
    triggerRef,
    panelRef,
    panelStyle,
    side: placement?.side ?? 'bottom',
    onAnimationEnd,
  };
}

export const panelClasses =
  'z-50 flex flex-col overflow-y-auto overscroll-contain rounded-field bg-cloud p-1.5 text-ink float-lg';

/**
 * The cloud-2 highlight behind the active row; slides (translate) from row to row. Its height
 * follows the row at once (not animated).
 */
export function useHighlight(
  panelRef: RefObject<HTMLDivElement | null>,
  activeId: string | null,
  mounted: boolean,
) {
  const [box, setBox] = useState<{ y: number; h: number } | null>(null);
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => {
    if (!mounted) {
      // A new opening starts fresh (no slide from where it was last time).
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset with the panel
      setBox(null);
      setPlaced(false);
      return;
    }
    const row = activeId ? document.getElementById(activeId) : null;
    // No active row: it stays where it was and fades out.
    if (row) setBox({ y: row.offsetTop, h: row.offsetHeight });
  }, [activeId, panelRef, mounted]);
  // The first time it appears it is put in place; after that it slides.
  useEffect(() => {
    if (!box || placed) return;
    const frame = requestAnimationFrame(() => setPlaced(true));
    return () => cancelAnimationFrame(frame);
  }, [box, placed]);
  if (!box) return null;
  return (
    <span
      aria-hidden
      data-placed={placed || undefined}
      className="dropdown-highlight rounded-[12px] bg-cloud-2"
      style={{
        left: 6,
        right: 6,
        height: box.h,
        translate: `0 ${box.y}px`,
        opacity: activeId ? 1 : 0,
      }}
    />
  );
}

/** Index of the next option whose label starts with `query` (wrapping), or -1. */
export function findTyped(
  labels: readonly string[],
  query: string,
  from: number,
  skip: (i: number) => boolean,
) {
  const q = query.toLocaleLowerCase();
  // Repeating one letter cycles through the matches ("b", "b" → the 2nd "B…").
  const single = q.length > 1 && [...q].every((c) => c === q[0]) ? q[0]! : null;
  const needle = single ?? q;
  const start = single || q.length === 1 ? from + 1 : from;
  for (let n = 0; n < labels.length; n++) {
    const i = (start + n) % labels.length;
    if (!skip(i) && labels[i]!.toLocaleLowerCase().startsWith(needle)) return i;
  }
  return -1;
}

export function useTypeahead() {
  const buffer = useRef('');
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (key: string): string => {
    window.clearTimeout(timer.current);
    buffer.current += key;
    timer.current = window.setTimeout(() => {
      buffer.current = '';
    }, TYPEAHEAD_MS);
    return buffer.current;
  };
}

export const isPrintable = (event: KeyboardEvent) =>
  event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;

// ── Select ───────────────────────────────────────────────────────────────────────────────────

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  /** Ties a `<label htmlFor>` to the button (Field passes it). */
  id?: string;
  /** The button (react-hook-form focuses it on an error). */
  ref?: Ref<HTMLButtonElement>;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Shown while the value matches no option (e.g. ''); never in the list. */
  placeholder?: string;
  disabled?: boolean;
  /** Adds a hidden input, for a plain <form> submit. */
  name?: string;
  onBlur?: () => void;
  /** `md` 48px (forms), `sm` 44px (filter bars). */
  size?: 'md' | 'sm';
  className?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  'aria-required'?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  [data: `data-${string}`]: string | undefined;
}

/**
 * A value from a list, dressed like the text field (DESIGN.md §6 forms). Keyboard: ↓/↑/Enter/
 * Space/Alt+↓ open it on the current value; in the list ↑/↓, Home/End, PageUp/PageDown move, Enter
 * or Space choose, Tab chooses and moves on, Esc closes without changing; typing letters jumps to
 * the matching option (open or closed). Focus stays on the button throughout
 * (aria-activedescendant), so it is back on the button when the list closes.
 */
export function Select({
  id,
  ref,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  name,
  onBlur,
  size = 'md',
  className,
  ...rest
}: SelectProps) {
  const {
    state: popupState,
    isOpen,
    mounted,
    open: openPopup,
    close: closePopup,
    triggerRef,
    panelRef,
    panelStyle,
    side,
    onAnimationEnd,
  } = usePopup({ matchWidth: true, align: 'start' });
  const listId = useId();
  const optionId = (i: number) => `${listId}-o${i}`;
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];
  const [active, setActive] = useState<number | null>(null);
  const typed = useTypeahead();
  const labels = options.map((o) => o.label);
  const isDisabled = (i: number) => Boolean(options[i]?.disabled);
  const highlight = useHighlight(panelRef, active !== null ? optionId(active) : null, mounted);
  // The list is named after the button's <label> (or its own aria-label); read when it opens.
  const [listLabel, setListLabel] = useState<string | undefined>(undefined);
  useImperativeHandle(ref, () => triggerRef.current as HTMLButtonElement, [triggerRef]);

  const firstEnabled = () => options.findIndex((o) => !o.disabled);
  const lastEnabled = () => {
    for (let i = options.length - 1; i >= 0; i--) if (!options[i]!.disabled) return i;
    return -1;
  };
  const step = (from: number, by: number) => {
    let i = from;
    let next = from;
    for (let n = 0; n < Math.abs(by); n++) {
      do i += Math.sign(by);
      while (i >= 0 && i < options.length && isDisabled(i));
      if (i < 0 || i >= options.length) break;
      next = i;
    }
    return next;
  };

  const show = (at: number) => {
    setActive(at >= 0 ? at : null);
    setListLabel(triggerRef.current?.labels?.[0]?.textContent ?? undefined);
    openPopup();
  };
  const choose = (i: number | null) => {
    const option = i === null ? undefined : options[i];
    if (option && !option.disabled && option.value !== value) onChange(option.value);
    closePopup(true);
  };

  // Keep the active row in view while moving with the keyboard.
  useEffect(() => {
    if (!isOpen || active === null) return;
    const row = document.getElementById(optionId(active));
    row?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optionId is derived from listId
  }, [active, isOpen]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const current = active ?? (selectedIndex >= 0 ? selectedIndex : -1);
    if (!isOpen) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        show(
          selectedIndex >= 0
            ? selectedIndex
            : event.key === 'ArrowUp'
              ? lastEnabled()
              : firstEnabled(),
        );
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        show(event.key === 'Home' ? firstEnabled() : lastEnabled());
      } else if (isPrintable(event)) {
        event.preventDefault();
        const found = findTyped(labels, typed(event.key), current, isDisabled);
        show(found >= 0 ? found : current);
      }
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (event.altKey && event.key === 'ArrowUp') choose(active);
        else
          setActive(
            current < 0 ? firstEnabled() : step(current, event.key === 'ArrowDown' ? 1 : -1),
          );
        break;
      case 'PageDown':
      case 'PageUp':
        event.preventDefault();
        setActive(step(Math.max(current, 0), event.key === 'PageDown' ? 10 : -10));
        break;
      case 'Home':
        event.preventDefault();
        setActive(firstEnabled());
        break;
      case 'End':
        event.preventDefault();
        setActive(lastEnabled());
        break;
      case 'Enter':
        event.preventDefault();
        choose(active);
        break;
      case 'Escape':
        // Only the list closes, not a dialog around it.
        event.preventDefault();
        event.stopPropagation();
        closePopup(true);
        break;
      case 'Tab':
        choose(active);
        break;
      default:
        if (event.key === ' ' || isPrintable(event)) {
          event.preventDefault();
          const query = typed(event.key);
          // Space in the middle of a search is part of it; on its own it chooses.
          if (event.key === ' ' && query.trim() === '') choose(active);
          else {
            const found = findTyped(labels, query, current, isDisabled);
            if (found >= 0) setActive(found);
          }
        }
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={mounted ? listId : undefined}
        aria-activedescendant={isOpen && active !== null ? optionId(active) : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? closePopup(true) : show(selectedIndex >= 0 ? selectedIndex : -1))}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className={cn(
          fieldClasses,
          'flex items-center justify-between gap-2 pr-3 text-left',
          size === 'sm' ? 'h-11 px-3 md:text-sm' : 'h-12',
          isOpen && 'border-olive',
          className,
        )}
        {...rest}
      >
        <span className={cn('min-w-0 truncate', !selected && 'text-muted/80')}>
          {selected?.label ?? placeholder ?? ''}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.8}
          className="dropdown-chevron size-5 shrink-0 text-muted"
        />
      </button>
      {name && <input type="hidden" name={name} value={value} />}
      {mounted && (
        <div
          ref={panelRef}
          id={listId}
          role="listbox"
          // A long list scrolls, and scroll boxes are tabbable in Chrome: focus stays on the button.
          tabIndex={-1}
          aria-labelledby={rest['aria-labelledby']}
          aria-label={rest['aria-labelledby'] ? undefined : (rest['aria-label'] ?? listLabel)}
          data-dropdown=""
          data-state={popupState}
          data-side={side}
          style={panelStyle}
          onAnimationEnd={onAnimationEnd}
          // Pressing a row must not take focus off the button.
          onMouseDown={(event) => event.preventDefault()}
          className={panelClasses}
        >
          {highlight}
          {options.map((option, i) => {
            const isSelected = i === selectedIndex;
            return (
              <div
                key={option.value}
                id={optionId(i)}
                role="option"
                data-value={option.value}
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                data-dropdown-item=""
                style={{ ['--i' as string]: i }}
                onPointerMove={() => !option.disabled && active !== i && setActive(i)}
                onClick={() => !option.disabled && choose(i)}
                className={cn(
                  'relative flex min-h-11 shrink-0 items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-base md:text-sm',
                  isSelected ? 'font-medium text-ink' : 'text-ink',
                  option.disabled && 'cursor-not-allowed opacity-50',
                )}
              >
                <span className="min-w-0">{option.label}</span>
                {isSelected && (
                  <Check
                    aria-hidden
                    strokeWidth={2.2}
                    className="size-4 shrink-0 text-olive-text"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
