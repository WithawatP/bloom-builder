import { expect, type Locator } from '@playwright/test';

/**
 * Chooses an option of the shared Select (components/ui/Dropdown.tsx, M5.4 polish) the way a
 * person does: opens the list, clicks the option (by its value or its visible label), and waits
 * for the list to close. Replaces Playwright's `selectOption`, which only works on <select>.
 */
export async function chooseOption(
  combobox: Locator,
  option: { value: string } | { label: string },
): Promise<void> {
  const page = combobox.page();
  await combobox.click();
  await expect(combobox).toHaveAttribute('aria-expanded', 'true');
  const listbox = page.locator('[role="listbox"][data-state="open"]');
  const target =
    'value' in option
      ? listbox.locator(`[role="option"][data-value="${option.value}"]`)
      : listbox.getByRole('option', { name: option.label, exact: true });
  await target.click();
  await expect(combobox).toHaveAttribute('aria-expanded', 'false');
}
