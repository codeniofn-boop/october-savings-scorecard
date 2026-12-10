import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocationPanel } from './nearby-places';

vi.mock('@tanstack/react-start', async importOriginal => {
  const original = await importOriginal<typeof import('@tanstack/react-start')>();
  return { ...original, useServerFn: (fn: unknown) => fn };
});

describe('Location country selection', () => {
  it('defaults a USD report to Canada and preserves a user change across currency switches', () => {
    const props = { transactions: [], onPlaces: vi.fn() };
    const { rerender } = render(<LocationPanel {...props} currency="USD" />);
    expect(screen.getByLabelText('Location country')).toHaveValue('ca');
    fireEvent.change(screen.getByLabelText('Location country'), { target: { value: 'us' } });
    rerender(<LocationPanel {...props} currency="CAD" />);
    expect(screen.getByLabelText('Location country')).toHaveValue('us');
  });
});
