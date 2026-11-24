'use client';

import { Volume2, VolumeX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/IconButton';
import { playSound } from '@/lib/sound/engine';
import { setSoundEnabled, useSoundEnabled } from '@/lib/sound/settings';

/** Speaker button in the shop headers (M5.4): sound effects on/off, remembered in localStorage. */
export function SoundToggle({ className }: { className?: string }) {
  const t = useTranslations('Sound');
  const on = useSoundEnabled();
  return (
    <IconButton
      className={className}
      data-sound="none"
      data-testid="sound-toggle"
      aria-label={on ? t('turnOff') : t('turnOn')}
      icon={
        on ? (
          <Volume2 strokeWidth={1.8} className="size-5" />
        ) : (
          <VolumeX strokeWidth={1.8} className="size-5" />
        )
      }
      onClick={() => {
        setSoundEnabled(!on);
        // Turning it on answers with the pop itself.
        if (!on) playSound('pop');
      }}
    />
  );
}
