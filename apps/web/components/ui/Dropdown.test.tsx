import { act, fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Select, type SelectOption } from './Dropdown';
import { Menu } from './Menu';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

afterEach(() => {
  vi.useRealTimers();
});

const PROVINCES: SelectOption[] = [
  { value: 'bangkok', label: 'Bangkok' },
  { value: 'nonthaburi', label: 'Nonthaburi', disabled: true },
  { value: 'pathum_thani', label: 'Pathum Thani' },
  { value: 'phuket', label: 'Phuket' },
];

function renderSelect(props: { value?: string; placeholder?: string } = {}) {
  const onChange = vi.fn();
  render(
    <div>
      <label htmlFor="province">Province</label>
      <Select
        id="province"
        value={props.value ?? 'bangkok'}
        onChange={onChange}
        options={PROVINCES}
        placeholder={props.placeholder}
      />
    </div>,
  );
  const combobox = screen.getByRole('combobox', { name: 'Province' });
  return { onChange, combobox };
}

const key = (el: Element, k: string, extra: object = {}) =>
  fireEvent.keyDown(el, { key: k, ...extra });
const listbox = () => screen.queryByRole('listbox');
const activeOption = (combobox: HTMLElement) => {
  const id = combobox.getAttribute('aria-activedescendant');
  return id ? document.getElementById(id) : null;
};

describe('Select (M5.4 polish)', () => {
  it('is a combobox named by its label, showing the chosen value; the list is closed', () => {
    const { combobox } = renderSelect();
    expect(combobox).toHaveTextContent('Bangkok');
    expect(combobox).toHaveAttribute('aria-haspopup', 'listbox');
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(listbox()).toBeNull();
  });

  it('shows the placeholder while the value matches no option', () => {
    const { combobox } = renderSelect({ value: '', placeholder: 'Choose a province' });
    expect(combobox).toHaveTextContent('Choose a province');
  });

  it('↓ opens on the current value, ↓ skips disabled options, Enter chooses and keeps focus', () => {
    const { combobox, onChange } = renderSelect();
    combobox.focus();
    key(combobox, 'ArrowDown');
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox', { name: 'Province' });
    expect(list).toHaveAttribute('data-state', 'open');
    expect(activeOption(combobox)).toHaveTextContent('Bangkok');
    expect(screen.getByRole('option', { name: 'Bangkok' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    key(combobox, 'ArrowDown');
    // Nonthaburi is disabled: skipped.
    expect(activeOption(combobox)).toHaveTextContent('Pathum Thani');
    key(combobox, 'Enter');
    expect(onChange).toHaveBeenCalledWith('pathum_thani');
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(combobox);
  });

  it('Home / End jump to the first / last option; ↑ at the top stays there', () => {
    const { combobox } = renderSelect({ value: 'pathum_thani' });
    key(combobox, 'Enter');
    key(combobox, 'End');
    expect(activeOption(combobox)).toHaveTextContent('Phuket');
    key(combobox, 'Home');
    expect(activeOption(combobox)).toHaveTextContent('Bangkok');
    key(combobox, 'ArrowUp');
    expect(activeOption(combobox)).toHaveTextContent('Bangkok');
  });

  it('Esc closes without changing, focus stays on the button, and no dialog around it closes', () => {
    const { combobox, onChange } = renderSelect();
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    combobox.focus();
    key(combobox, ' ');
    key(combobox, 'ArrowDown');
    key(combobox, 'Escape');
    document.removeEventListener('keydown', outer);
    expect(onChange).not.toHaveBeenCalled();
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(combobox);
    // Space and ↓ go on as usual; Esc stops at the list (a <dialog> would close on it).
    expect(outer.mock.calls.map(([event]) => (event as KeyboardEvent).key)).toEqual([
      ' ',
      'ArrowDown',
    ]);
  });

  it('typing letters finds an option, closed or open (repeating a letter cycles)', () => {
    const { combobox, onChange } = renderSelect();
    key(combobox, 'p');
    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    expect(activeOption(combobox)).toHaveTextContent('Pathum Thani');
    key(combobox, 'p');
    expect(activeOption(combobox)).toHaveTextContent('Phuket');
    key(combobox, 'Enter');
    expect(onChange).toHaveBeenCalledWith('phuket');
  });

  it('Tab chooses the active option and closes', () => {
    const { combobox, onChange } = renderSelect();
    key(combobox, 'ArrowDown');
    key(combobox, 'End');
    key(combobox, 'Tab');
    expect(onChange).toHaveBeenCalledWith('phuket');
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
  });

  it('a click opens it, a click on an option chooses it; choosing the same value is no change', () => {
    const { combobox, onChange } = renderSelect();
    fireEvent.click(combobox);
    fireEvent.click(screen.getByRole('option', { name: 'Bangkok' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(combobox);
    fireEvent.click(screen.getByRole('option', { name: 'Nonthaburi' }));
    expect(onChange).not.toHaveBeenCalled(); // disabled
    fireEvent.click(screen.getByRole('option', { name: 'Phuket' }));
    expect(onChange).toHaveBeenCalledWith('phuket');
  });

  it('animates out: the list stays (data-state="closing") until the exit has played', () => {
    vi.useFakeTimers();
    const { combobox } = renderSelect();
    key(combobox, 'ArrowDown');
    key(combobox, 'Escape');
    expect(screen.getByRole('listbox', { hidden: true })).toHaveAttribute('data-state', 'closing');
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(listbox()).toBeNull();
  });

  it('is disabled like a native select', () => {
    render(
      <Select aria-label="District" value="" onChange={vi.fn()} options={PROVINCES} disabled />,
    );
    const combobox = screen.getByRole('combobox', { name: 'District' });
    expect(combobox).toBeDisabled();
  });
});

/** The address form's way of using it: react-hook-form Controller, validation, focus on error. */
function AddressForm({ onSubmit }: { onSubmit: (values: { province: string }) => void }) {
  const { control, handleSubmit } = useForm<{ province: string }>({
    defaultValues: { province: '' },
  });
  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <label htmlFor="p">Province</label>
      <Controller
        control={control}
        name="province"
        rules={{ required: true }}
        render={({ field }) => (
          <Select
            id="p"
            ref={field.ref}
            name={field.name}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            placeholder="Choose"
            options={PROVINCES}
          />
        )}
      />
      <button type="submit">Save</button>
    </form>
  );
}

describe('Select in a react-hook-form form', () => {
  it('an empty required value focuses the select; a chosen one is submitted as is', async () => {
    const onSubmit = vi.fn();
    render(<AddressForm onSubmit={onSubmit} />);
    const combobox = screen.getByRole('combobox', { name: 'Province' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(combobox);

    key(combobox, 'p');
    key(combobox, 'Enter');
    expect(combobox).toHaveTextContent('Pathum Thani');
    // The hidden input carries the value for a plain form submit too.
    expect(document.querySelector('input[name="province"]')).toHaveValue('pathum_thani');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    });
    expect(onSubmit).toHaveBeenCalledWith({ province: 'pathum_thani' }, expect.anything());
  });
});

describe('Menu (M5.4 polish)', () => {
  function renderMenu() {
    const rename = vi.fn();
    const remove = vi.fn();
    render(
      <Menu
        label="Preset actions"
        items={[
          { key: 'rename', label: 'Rename', onSelect: rename },
          { key: 'off', label: 'Off', disabled: true },
          { key: 'delete', label: 'Delete', tone: 'danger', onSelect: remove },
          { key: 'orders', label: 'My orders', href: '/orders', current: true },
        ]}
      />,
    );
    const button = screen.getByRole('button', { name: 'Preset actions' });
    return { rename, remove, button };
  }

  it('Enter opens on the first item; ↓ skips disabled ones and wraps; Esc closes back to the button', () => {
    const { button } = renderMenu();
    button.focus();
    key(button, 'Enter');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const menu = screen.getByRole('menu', { name: 'Preset actions' });
    expect(document.activeElement).toHaveTextContent('Rename');
    key(menu, 'ArrowDown');
    expect(document.activeElement).toHaveTextContent('Delete');
    key(menu, 'ArrowDown');
    expect(document.activeElement).toHaveTextContent('My orders');
    expect(document.activeElement).toHaveAttribute('aria-current', 'page');
    key(menu, 'ArrowDown');
    expect(document.activeElement).toHaveTextContent('Rename');
    key(menu, 'Escape');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(button);
  });

  it('↑ opens on the last item; letters jump; End/Home', () => {
    const { button } = renderMenu();
    key(button, 'ArrowUp');
    expect(document.activeElement).toHaveTextContent('My orders');
    const menu = screen.getByRole('menu');
    key(menu, 'd');
    expect(document.activeElement).toHaveTextContent('Delete');
    key(menu, 'Home');
    expect(document.activeElement).toHaveTextContent('Rename');
    key(menu, 'End');
    expect(document.activeElement).toHaveTextContent('My orders');
  });

  it('choosing an item runs it once and closes; a click outside closes', () => {
    const { button, remove } = renderMenu();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.pointerDown(document.body);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('a disabled item cannot be chosen', () => {
    const { button } = renderMenu();
    fireEvent.click(button);
    expect(screen.getByRole('menuitem', { name: 'Off' })).toBeDisabled();
  });
});
