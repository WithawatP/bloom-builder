import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { Field } from './Field';
import { IconButton } from './IconButton';
import { Input } from './Input';

describe('UI kit', () => {
  it('Field ties the label, hint and error to the control', () => {
    const { rerender } = render(
      <Field label="Email" hint="We never share it">
        {(props) => <Input {...props} />}
      </Field>,
    );
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAccessibleDescription('We never share it');
    expect(input).not.toHaveAttribute('aria-invalid');

    rerender(
      <Field label="Email" hint="We never share it" error="Required">
        {(props) => <Input {...props} />}
      </Field>,
    );
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Required');
  });

  it('IconButton exposes its aria-label as the accessible name', () => {
    render(<IconButton aria-label="Open menu" icon={<svg />} />);
    expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument();
  });

  it('Button in loading state is disabled and busy', () => {
    render(<Button loading>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });
});
