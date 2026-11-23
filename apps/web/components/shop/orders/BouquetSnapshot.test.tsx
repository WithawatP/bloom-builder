import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BouquetSnapshot } from './BouquetSnapshot';

const props = { size: 80, className: 'size-20', iconClassName: 'size-10' };

describe('BouquetSnapshot', () => {
  it('shows the snapshot', () => {
    render(<BouquetSnapshot src="http://192.168.1.5:4000/snapshots/a.webp" alt="ช่อ" {...props} />);
    expect(screen.getByRole('img', { name: 'ช่อ' })).toHaveAttribute(
      'src',
      'http://192.168.1.5:4000/snapshots/a.webp',
    );
  });

  it('a picture that does not load becomes the bouquet placeholder, not a broken image', () => {
    const { container } = render(
      <BouquetSnapshot src="http://localhost:4000/snapshots/a.webp" alt="ช่อ" {...props} />,
    );
    fireEvent.error(screen.getByRole('img', { name: 'ช่อ' }));
    expect(container.querySelector('img')).toBeNull();
    const placeholder = container.querySelector('[data-snapshot-placeholder]');
    expect(placeholder).toHaveAttribute('role', 'img');
    expect(placeholder).toHaveAccessibleName('ช่อ');
  });

  it('no snapshot: the placeholder, hidden from screen readers when decorative', () => {
    const { container } = render(<BouquetSnapshot src={null} alt="" {...props} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('[data-snapshot-placeholder]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});
