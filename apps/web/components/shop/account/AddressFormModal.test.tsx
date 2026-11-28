import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import en from '@/messages/en.json';
import th from '@/messages/th.json';
import { AddressFormModal } from './AddressFormModal';

beforeAll(() => {
  // jsdom has no modal dialog support.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

function renderModal(locale: 'th' | 'en' = 'th') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === 'th' ? th : en}
      timeZone="Asia/Bangkok"
    >
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <AddressFormModal open isFirst onClose={vi.fn()} />
        </ToastProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

/** Opens the dropdown named `label` and picks `option` (the shared Select, M5.4 polish). */
function choose(label: string, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: label }));
  fireEvent.click(screen.getByRole('option', { name: option }));
}

/** The value the form submits for `name` (the Select's hidden input). */
const valueOf = (name: string) =>
  document.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`)?.value;

describe('AddressFormModal cascade', () => {
  it('fills the postcode from province → district → subdistrict and labels by province', () => {
    renderModal('th');
    expect(screen.getByRole('combobox', { name: th.Address.district })).toBeDisabled();

    choose(th.Address.province, th.Province.bangkok);
    expect(valueOf('province')).toBe('bangkok');
    choose(th.Address.khet, 'เขตวัฒนา'); // Bangkok → เขต
    choose(th.Address.khwaeng, 'แขวงคลองเตยเหนือ'); // Bangkok → แขวง

    expect(screen.getByLabelText(th.Address.postcode)).toHaveValue('10110');

    // Changing the province clears everything below it.
    choose(th.Address.province, th.Province.pathum_thani);
    expect(screen.getByRole('combobox', { name: th.Address.amphoe })).toBeEnabled();
    expect(valueOf('district')).toBe('');
    expect(screen.getByRole('combobox', { name: th.Address.tambon })).toBeDisabled();
    expect(screen.getByLabelText(th.Address.postcode)).toHaveValue('');
  });

  it('shows English names but keeps the Thai value', () => {
    renderModal('en');
    choose(en.Address.province, en.Province.bangkok);
    choose(en.Address.khet, 'Watthana');
    expect(valueOf('district')).toBe('เขตวัฒนา');
    choose(en.Address.khwaeng, 'Khlong Toei Nuea');
    expect(valueOf('subdistrict')).toBe('แขวงคลองเตยเหนือ');
    expect(screen.getByLabelText(en.Address.postcode)).toHaveValue('10110');
  });
});
