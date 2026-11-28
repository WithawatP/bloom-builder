import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogFlower } from '@bloom-builder/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import th from '@/messages/th.json';
import { BUNDLED_THUMBNAILS, thumbnailSrc } from './FlowerThumb';
import { FlowerTile } from './FlowerTile';
import { FLOWER_MODEL_VERSIONS } from './scene/models/available-models';

const rose: CatalogFlower = {
  id: '64b000000000000000000001',
  slug: 'rose-pink',
  name: { th: 'กุหลาบชมพู', en: 'Pink rose' },
  description: { th: '', en: '' },
  pricePerStemSatang: 4_500,
  colorHex: '#e2a49c',
  modelKey: 'rose_pink',
  thumbnailUrl: null,
  sellableStock: 12,
  soldOut: false,
};

function renderTile(flower: CatalogFlower, inBouquet: number, onAdd = vi.fn()) {
  render(
    <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
      <FlowerTile flower={flower} inBouquet={inBouquet} onAdd={onAdd} />
    </NextIntlClientProvider>,
  );
  return { onAdd, button: screen.getByRole('button') };
}

describe('FlowerTile', () => {
  it('normal: shows name and price, adds on tap', () => {
    const { button, onAdd } = renderTile(rose, 0);
    expect(screen.getByText('กุหลาบชมพู')).toBeInTheDocument();
    expect(screen.getByText('฿45')).toBeInTheDocument();
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleName('เพิ่มกุหลาบชมพู ฿45');
    // Resting depth (shadow-sm layer) that rises on hover; not raised.
    expect(button.className).toContain('depth');
    expect(button).not.toHaveAttribute('data-raised');
    fireEvent.click(button);
    expect(onAdd).toHaveBeenCalledWith(rose, expect.anything());
  });

  it('in the bouquet: olive ring, badge and still tappable to add another stem', () => {
    const { button, onAdd } = renderTile(rose, 2);
    // The md shadow + olive ring layer is shown (it fades in: M5.4 polish).
    expect(button).toHaveAttribute('data-raised');
    expect(button.className).toContain('inset_0_0_0_2px_var(--color-olive)');
    expect(button).toHaveAccessibleName('เพิ่มกุหลาบชมพู ฿45, ในช่อ 2 ดอก');
    expect(button).toHaveTextContent('2');
    fireEvent.click(button);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('sold out: faded, "หมดชั่วคราว" and disabled', () => {
    const { button, onAdd } = renderTile({ ...rose, sellableStock: 0, soldOut: true }, 0);
    expect(button).toBeDisabled();
    expect(screen.getByText('หมดชั่วคราว')).toHaveClass('text-danger');
    fireEvent.click(button);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('shows "เหลือ n" instead of the price once the bouquet uses all the stock', () => {
    renderTile({ ...rose, sellableStock: 2 }, 2);
    expect(screen.getByText('เหลือ 2')).toBeInTheDocument();
    expect(screen.queryByText('฿45')).not.toBeInTheDocument();
  });

  it('uses the thumbnail rendered from the model for a known model key (M6.5)', () => {
    const { container } = render(
      <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
        <FlowerTile flower={rose} inBouquet={0} onAdd={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      `/thumbnails/flower_rose_pink.v${FLOWER_MODEL_VERSIONS.rose}.webp`,
    );
  });

  it('every bundled thumbnail is in public/thumbnails', () => {
    for (const modelKey of BUNDLED_THUMBNAILS) {
      const src = thumbnailSrc({ thumbnailUrl: null, modelKey })!;
      const file = join(process.cwd(), 'public', src);
      expect(existsSync(file), file).toBe(true);
    }
  });
});
