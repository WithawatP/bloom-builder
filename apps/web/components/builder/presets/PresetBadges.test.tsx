import type { PresetAvailability, PresetFlowerIssue } from '@bloom-builder/shared';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { presetBadges } from './preset-badges';
import { PresetBadges } from './PresetBadges';

const id = (n: number) => n.toString(16).padStart(24, '0');

function issue(
  n: number,
  reason: PresetFlowerIssue['reason'],
  needed: number,
  available = 0,
): PresetFlowerIssue {
  return {
    flowerId: id(n),
    reason,
    name: { th: `ดอก${n}`, en: `Flower ${n}` },
    needed,
    available,
  };
}

function availability(over: Partial<PresetAvailability> = {}): PresetAvailability {
  return {
    status: 'ok',
    soldOutFlowers: [],
    paper: null,
    ribbon: null,
    priceSatang: 50000,
    ...over,
  };
}

function texts(a: PresetAvailability, locale: 'th' | 'en' = 'th') {
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'th' ? th : en}
      timeZone="Asia/Bangkok"
    >
      <PresetBadges availability={a} />
    </NextIntlClientProvider>,
  );
  return screen.getAllByText(/./, { selector: 'span.break-words' }).map((el) => el.textContent);
}

describe('presetBadges', () => {
  it('ready when nothing is missing', () => {
    expect(presetBadges(availability())).toEqual([{ kind: 'ok' }]);
  });

  it('counts stems, not flowers: every stem of a discontinued flower, the short stems of a sold-out one', () => {
    const badges = presetBadges(
      availability({
        status: 'sold_out',
        soldOutFlowers: [
          issue(1, 'discontinued', 3),
          issue(2, 'discontinued', 1),
          issue(3, 'sold_out', 2, 1),
          issue(4, 'sold_out', 1),
        ],
      }),
    );
    expect(badges.map((b) => [b.kind, 'count' in b ? b.count : null])).toEqual([
      ['discontinued', 4],
      ['sold_out', 2],
    ]);
  });

  it('a discontinued paper and ribbon make one wrap badge', () => {
    const name = { th: 'x', en: 'x' };
    expect(
      presetBadges(
        availability({
          status: 'discontinued',
          paper: { optionId: id(9), name },
          ribbon: { optionId: id(8), name: null },
        }),
      ),
    ).toEqual([{ kind: 'wrap', which: 'both', names: [name, null] }]);
  });
});

describe('PresetBadges', () => {
  it('th: "เลิกขายแล้ว 4 ดอก" and "หมดชั่วคราว 2 ดอก", names only in the tooltip', () => {
    const a = availability({
      status: 'sold_out',
      soldOutFlowers: [issue(1, 'discontinued', 4), issue(2, 'sold_out', 2)],
      ribbon: { optionId: id(7), name: { th: 'โบว์เขียว', en: 'Green' } },
    });
    expect(texts(a)).toEqual(['เลิกขายแล้ว 4 ดอก', 'หมดชั่วคราว 2 ดอก', 'โบว์เลิกขายแล้ว']);
    expect(screen.getByText('เลิกขายแล้ว 4 ดอก').parentElement).toHaveAttribute('title', 'ดอก1');
    expect(screen.queryByText(/ดอก1/)).toBeNull();
  });

  it('en: plural stems', () => {
    const a = availability({
      status: 'sold_out',
      soldOutFlowers: [issue(1, 'discontinued', 6), issue(2, 'sold_out', 1)],
    });
    expect(texts(a, 'en')).toEqual(['6 stems discontinued', '1 stem out of stock']);
  });

  it('ready', () => {
    expect(texts(availability())).toEqual(['พร้อมสั่ง']);
  });
});
