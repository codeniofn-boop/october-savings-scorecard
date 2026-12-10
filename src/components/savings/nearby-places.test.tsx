import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationPanel } from './nearby-places';

const { locate, nearby } = vi.hoisted(() => ({ locate: vi.fn(), nearby: vi.fn() }));
vi.mock('@/lib/location.functions', () => ({ findLocationFn: locate, nearbyPlacesFn: nearby }));
vi.mock('@tanstack/react-start', async importOriginal => {
  const original = await importOriginal<typeof import('@tanstack/react-start')>();
  return { ...original, useServerFn: (fn: unknown) => fn };
});

describe('Location country selection', () => {
  beforeEach(() => {
    locate.mockReset();
    nearby.mockReset();
  });

  it('defaults a USD report to Canada and preserves a user change across currency switches', () => {
    const props = { transactions: [], onPlaces: vi.fn() };
    const { rerender } = render(<LocationPanel {...props} currency="USD" />);
    expect(screen.getByLabelText('Location country')).toHaveValue('ca');
    fireEvent.change(screen.getByLabelText('Location country'), { target: { value: 'us' } });
    rerender(<LocationPanel {...props} currency="CAD" />);
    expect(screen.getByLabelText('Location country')).toHaveValue('us');
  });

  it('reports a failed gas-station lookup without claiming the area has none', async () => {
    locate.mockResolvedValue({ location: { lat: 43.6532, lon: -79.3832, label: 'Toronto, Ontario' }, error: null });
    nearby
      .mockResolvedValueOnce({ places: [], overpassServer: 'overpass-api.de', cached: false, error: null })
      .mockResolvedValueOnce({ places: [], overpassServer: null, cached: false, error: 'Nearby places are temporarily unavailable.' });
    render(<LocationPanel transactions={[]} currency="CAD" onPlaces={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('City or postal code'), { target: { value: 'Toronto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    fireEvent.change(await screen.findByLabelText('Nearby place type'), { target: { value: 'gas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load gas stations right now — try again");
    expect(screen.queryByText('No gas stations in this area')).not.toBeInTheDocument();
  });
});
