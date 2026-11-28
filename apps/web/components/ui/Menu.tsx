'use client';

// Menu button of the shared dropdown (./Dropdown.tsx has the panel, placement, motion and Select).
import { MoreHorizontal } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import {
  findTyped,
  isPrintable,
  panelClasses,
  useHighlight,
  usePopup,
  useTypeahead,
} from './Dropdown';
import { iconButtonClasses } from './IconButton';

export interface MenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  /** Runs after the menu starts closing. */
  onSelect?: () => void;
  /** A link instead of an action (next-intl Link, locale-aware). */
  href?: string;
  /** The page this link points to is the current one. */
  current?: boolean;
  tone?: 'default' | 'danger' | 'muted';
  disabled?: boolean;
  /** A thin line above this item. */
  separatorBefore?: boolean;
}

export interface MenuProps {
  /** Accessible name of the button and the menu. */
  label: string;
  items: readonly MenuItem[];
  /** Non-interactive content at the top of the panel (e.g. who is signed in). */
  header?: ReactNode;
  /** Button content; default "…" icon (then `label` is its aria-label). */
  trigger?: ReactNode;
  /** Replaces the default ghost icon-button look of the trigger. */
  triggerClassName?: string;
  /** Which edge of the button the panel lines up with. */
  align?: 'start' | 'end';
  className?: string;
}

/**
 * A button opening a list of actions or links. Keyboard: Enter/Space/↓ open on the first item, ↑
 * on the last; in the menu ↑/↓ (wrapping), Home/End, typed letters move; Enter/Space activate; Esc
 * closes and puts focus back on the button; Tab closes. Opened with the pointer, focus goes to the
 * menu itself and the highlight follows the pointer.
 */
export function Menu({
  label,
  items,
  header,
  trigger,
  triggerClassName,
  align = 'end',
  className,
}: MenuProps) {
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
  } = usePopup({ matchWidth: false, align });
  const menuId = useId();
  const itemId = (i: number) => `${menuId}-i${i}`;
  const [active, setActive] = useState<number | null>(null);
  const focusOnOpen = useRef<'first' | 'last' | 'menu'>('menu');
  const typed = useTypeahead();
  const isDisabled = (i: number) => Boolean(items[i]?.disabled);
  const highlight = useHighlight(panelRef, active !== null ? itemId(active) : null, mounted);

  const focusItem = (i: number) => {
    setActive(i);
    document.getElementById(itemId(i))?.focus({ preventScroll: true });
  };
  const enabled = items.map((_, i) => i).filter((i) => !isDisabled(i));

  useEffect(() => {
    if (!isOpen) return;
    const target = focusOnOpen.current;
    if (target === 'menu' || enabled.length === 0) panelRef.current?.focus({ preventScroll: true });
    else focusItem(target === 'first' ? enabled[0]! : enabled[enabled.length - 1]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, [isOpen]);

  const show = (focus: 'first' | 'last' | 'menu') => {
    focusOnOpen.current = focus;
    setActive(null);
    openPopup();
  };

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const at = active === null ? -1 : enabled.indexOf(active);
    const go = (n: number) => focusItem(enabled[(n + enabled.length) % enabled.length]!);
    if (enabled.length === 0 && event.key !== 'Escape' && event.key !== 'Tab') return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        go(at + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        go(at < 0 ? -1 : at - 1);
        break;
      case 'Home':
        event.preventDefault();
        go(0);
        break;
      case 'End':
        event.preventDefault();
        go(-1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closePopup(true);
        break;
      case 'Tab':
        closePopup(false);
        break;
      default:
        if (isPrintable(event)) {
          const found = findTyped(
            items.map((item) => item.label),
            typed(event.key),
            active ?? -1,
            isDisabled,
          );
          if (found >= 0) {
            event.preventDefault();
            focusItem(found);
          }
        }
    }
  }

  const activate = (item: MenuItem) => {
    closePopup(!item.href);
    item.onSelect?.();
  };

  return (
    <div className={cn('relative', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={trigger ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={mounted ? menuId : undefined}
        onClick={() => (isOpen ? closePopup(true) : show('menu'))}
        onKeyDown={(event) => {
          if (isOpen) return;
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            show('first');
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            show('last');
          }
        }}
        className={triggerClassName ?? iconButtonClasses({ variant: 'ghost' })}
      >
        {trigger ?? <MoreHorizontal aria-hidden strokeWidth={2} className="size-5" />}
      </button>
      {mounted && (
        <div
          ref={panelRef}
          id={menuId}
          role="menu"
          aria-label={label}
          tabIndex={-1}
          data-dropdown=""
          data-state={popupState}
          data-side={side}
          style={panelStyle}
          onAnimationEnd={onAnimationEnd}
          onKeyDown={onMenuKeyDown}
          className={cn(panelClasses, 'min-w-56 outline-none')}
        >
          {highlight}
          {header && (
            <div role="none" data-dropdown-item="" className="relative px-3 pt-2 pb-3">
              {header}
            </div>
          )}
          {items.map((item, i) => {
            const rowClasses = cn(
              'relative flex min-h-11 w-full shrink-0 items-center gap-2.5 rounded-[12px] px-3 text-left text-sm outline-none',
              'disabled:cursor-not-allowed disabled:opacity-50',
              item.tone === 'danger'
                ? 'text-danger'
                : item.tone === 'muted'
                  ? 'text-muted'
                  : 'text-ink',
              item.current && 'font-medium',
            );
            const content = (
              <>
                {item.icon && (
                  <span aria-hidden className="inline-flex shrink-0">
                    {item.icon}
                  </span>
                )}
                {item.label}
              </>
            );
            const common = {
              id: itemId(i),
              role: 'menuitem',
              tabIndex: -1,
              'data-dropdown-item': '',
              style: { ['--i' as string]: i } as CSSProperties,
              onPointerMove: () => {
                if (!item.disabled && active !== i) focusItem(i);
              },
              onFocus: () => setActive(i),
            };
            return (
              <div key={item.key} role="none" className="contents">
                {item.separatorBefore && (
                  <div role="separator" className="relative mx-2 my-1.5 h-px shrink-0 bg-line" />
                )}
                {item.href ? (
                  <Link
                    {...common}
                    href={item.href}
                    aria-current={item.current ? 'page' : undefined}
                    onClick={() => activate(item)}
                    className={rowClasses}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    {...common}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => activate(item)}
                    className={rowClasses}
                  >
                    {content}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
