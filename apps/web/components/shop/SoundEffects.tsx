'use client';

import { useEffect } from 'react';
import { playSound } from '@/lib/sound/engine';

/** What counts as "a button" for the click pop. */
const PRESSABLE =
  'button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="radio"], [role="switch"], label:has(input[type="radio"], input[type="checkbox"])';

/**
 * The shop's click pop (M5.4): one listener on the document, so every button, link, chip and tab
 * of the customer pages pops when pressed — never on hover. Controls with their own sound (flower
 * cards chime instead) or none (the speaker toggle) carry `data-sound="none"`. Mounted in the shop
 * layout only, so /admin is silent; aria-disabled controls stay silent too.
 */
export function SoundEffects() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const control = target.closest(PRESSABLE);
      if (!control || control.closest('[data-sound="none"]')) return;
      if (control.getAttribute('aria-disabled') === 'true') return;
      playSound('pop');
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);
  return null;
}
