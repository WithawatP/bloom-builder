'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';
import { useBuilderStore } from '@/stores/builder-store';
import { useBuilderUiStore } from '@/stores/builder-ui-store';
import { ResetViewIcon, RotateIcon, UndoIcon } from './icons';

/**
 * Round tool buttons (DESIGN.md §9): rotate view, reset view, undo, and remove the stem selected
 * in the scene. 50px in the desktop layout, 44px on phones and tablets.
 */
export function ToolButtons({
  onRemoveSelected,
  className,
}: {
  onRemoveSelected: () => void;
  className?: string;
}) {
  const t = useTranslations('Builder.tools');
  const canUndo = useBuilderStore((s) => s.history.length > 0);
  const undo = useBuilderStore((s) => s.undo);
  const selectedStemId = useBuilderUiStore((s) => s.selectedStemId);
  // The selected stem may have gone (undo), so check it is still in the bouquet.
  const hasSelection = useBuilderStore(
    (s) => selectedStemId !== null && s.stems.some((stem) => stem.id === selectedStemId),
  );
  const sendCamera = useBuilderUiStore((s) => s.sendCamera);
  const iconClass = 'size-5 desk:size-[21px]';
  // 44px on phones and tablets, 50px (IconButton "lg") in the desktop layout.
  const buttonClass = 'desk:size-[50px]';

  return (
    <div
      role="toolbar"
      aria-label={t('label')}
      aria-orientation="vertical"
      className={cn('flex flex-col gap-3 desk:gap-4', className)}
    >
      <IconButton
        size="md"
        className={buttonClass}
        aria-label={t('rotate')}
        icon={<RotateIcon className={iconClass} />}
        onClick={() => sendCamera('rotate')}
      />
      <IconButton
        size="md"
        className={buttonClass}
        aria-label={t('reset')}
        icon={<ResetViewIcon className={iconClass} />}
        onClick={() => sendCamera('reset')}
      />
      <IconButton
        size="md"
        className={buttonClass}
        aria-label={t('undo')}
        icon={<UndoIcon className={iconClass} />}
        disabled={!canUndo}
        onClick={undo}
      />
      <IconButton
        size="md"
        className={cn(buttonClass, 'text-danger')}
        aria-label={t('remove')}
        icon={<Trash2 strokeWidth={1.8} className={iconClass} />}
        disabled={!hasSelection}
        onClick={onRemoveSelected}
      />
    </div>
  );
}
