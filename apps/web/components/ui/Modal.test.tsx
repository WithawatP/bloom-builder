import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import th from '@/messages/th.json';
import { Modal } from './Modal';

beforeAll(() => {
  // jsdom has no modal dialog support.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

function renderModal(props: { dismissible?: boolean } = {}) {
  const onClose = vi.fn();
  render(
    <NextIntlClientProvider locale="th" messages={th} timeZone="Asia/Bangkok">
      <Modal open onClose={onClose} title="ที่อยู่" {...props}>
        <p>ข้อความในหน้าต่าง</p>
      </Modal>
    </NextIntlClientProvider>,
  );
  // The ::backdrop is the dialog element itself; the panel fills the dialog box.
  const backdrop = screen.getByRole('dialog', { hidden: true });
  const inside = screen.getByText('ข้อความในหน้าต่าง');
  return { onClose, backdrop, inside };
}

/** A press on `down`, a release on `up`, and the click the browser then sends to `clickOn`. */
function press(down: Element, up: Element, clickOn: Element) {
  fireEvent.pointerDown(down);
  fireEvent.pointerUp(up);
  fireEvent.click(clickOn);
}

describe('Modal backdrop', () => {
  it('closes when the press and the release are both on the backdrop', () => {
    const { onClose, backdrop } = renderModal();
    press(backdrop, backdrop, backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open when a text selection starts inside and ends on the backdrop', () => {
    const { onClose, backdrop, inside } = renderModal();
    // The click goes to the common ancestor, the dialog — it must not count.
    press(inside, backdrop, backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open when a press on the backdrop is released inside', () => {
    const { onClose, backdrop, inside } = renderModal();
    press(backdrop, inside, backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ignores clicks inside and a stale press from an earlier drag', () => {
    const { onClose, backdrop, inside } = renderModal();
    press(inside, inside, inside);
    press(inside, backdrop, backdrop);
    // A click with no press first (e.g. synthetic) does not close it either.
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
    press(backdrop, backdrop, backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('never closes from the backdrop when not dismissible', () => {
    const { onClose, backdrop } = renderModal({ dismissible: false });
    press(backdrop, backdrop, backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });
});
