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

describe('AddressFormModal cascade', () => {
  it('fills the postcode from province → district → subdistrict and labels by province', () => {
    renderModal('th');
    const province = screen.getByLabelText(th.Address.province);
    expect(screen.getByLabelText(th.Address.district)).toBeDisabled();

    fireEvent.change(province, { target: { value: 'bangkok' } });
    const district = screen.getByLabelText(th.Address.khet); // Bangkok → เขต
    fireEvent.change(district, { target: { value: 'เขตวัฒนา' } });
    const subdistrict = screen.getByLabelText(th.Address.khwaeng); // Bangkok → แขวง
    fireEvent.change(subdistrict, { target: { value: 'แขวงคลองเตยเหนือ' } });

    expect(screen.getByLabelText(th.Address.postcode)).toHaveValue('10110');

    // Changing the province clears everything below it.
    fireEvent.change(province, { target: { value: 'pathum_thani' } });
    expect(screen.getByLabelText(th.Address.amphoe)).toHaveValue('');
    expect(screen.getByLabelText(th.Address.tambon)).toBeDisabled();
    expect(screen.getByLabelText(th.Address.postcode)).toHaveValue('');
  });

  it('shows English names but keeps the Thai value', () => {
    renderModal('en');
    fireEvent.change(screen.getByLabelText(en.Address.province), { target: { value: 'bangkok' } });
    const district = screen.getByLabelText(en.Address.khet);
    const option = screen.getByRole('option', { name: 'Watthana' });
    expect(option).toHaveValue('เขตวัฒนา');
    fireEvent.change(district, { target: { value: 'เขตวัฒนา' } });
    expect(screen.getByRole('option', { name: 'Khlong Toei Nuea' })).toHaveValue('แขวงคลองเตยเหนือ');
  });
});
