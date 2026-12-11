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
    await screen.findByText(/No grocery[a-z ]* found nearby/);
    fireEvent.change(await screen.findByLabelText('Nearby place type'), { target: { value: 'gas' } });
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load gas stations right now — try again");
    expect(screen.queryByText('No gas stations in this area')).not.toBeInTheDocument();
  });
  it('shows the search limit instead of a generic failure', async () => {
    locate.mockResolvedValue({ location: { lat: 43.6532, lon: -79.3832, label: 'Toronto, Ontario' }, error: null });
    nearby.mockResolvedValue({ places: [], overpassServer: null, cached: false, error: 'Too many searches. Try again in a few minutes.' });
    render(<LocationPanel transactions={[]} currency="CAD" onPlaces={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('City or postal code'), { target: { value: 'Toronto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many searches. Try again in a few minutes.');
  });
  it('searches on type selection and instantly reuses each location/type result', async () => {
    locate.mockResolvedValue({ location: { lat: 43.6532, lon: -79.3832, label: 'Toronto, Ontario' }, error: null });
    nearby.mockResolvedValue({ places: [], error: null });
    render(<LocationPanel transactions={[]} currency="CAD" onPlaces={vi.fn()} />);
    expect(nearby).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('City or postal code'), { target: { value: 'Toronto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    await screen.findByText(/No grocery[a-z ]* found nearby/);
    expect(nearby).toHaveBeenLastCalledWith({ data: { lat: 43.6532, lon: -79.3832, kind: 'groceries' } });
    fireEvent.change(screen.getByLabelText('Nearby place type'), { target: { value: 'gas' } });
    await screen.findByText(/No gas[a-z ]* found nearby/);
    expect(nearby).toHaveBeenLastCalledWith({ data: { lat: 43.6532, lon: -79.3832, kind: 'gas' } });
    fireEvent.change(screen.getByLabelText('Nearby place type'), { target: { value: 'groceries' } });
    expect(screen.getByText(/No grocery[a-z ]* found nearby/)).toBeInTheDocument();
    expect(nearby).toHaveBeenCalledTimes(2);
    expect(locate).toHaveBeenCalledTimes(1);
  });

  it('keeps gas searching visible until its selected-type request settles', async () => {
    locate.mockResolvedValue({ location: { lat: 43.6532, lon: -79.3832, label: 'Toronto, Ontario' }, error: null });
    nearby.mockImplementation(() => new Promise(() => {}));
    render(<LocationPanel transactions={[]} currency="CAD" onPlaces={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Nearby place type'), { target: { value: 'gas' } });
    fireEvent.change(screen.getByLabelText('City or postal code'), { target: { value: 'Toronto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    expect(await screen.findByText(/Step 2 of 2: searching nearby gas stations/)).toBeInTheDocument();
    expect(screen.getByLabelText('Nearby place type')).toBeDisabled();
  });

  it('lets a slow search be cancelled and ignores its late answer', async () => {
    locate.mockResolvedValue({ location: { lat: 43.6532, lon: -79.3832, label: 'Toronto, Ontario' }, error: null });
    let answer: (value: unknown) => void = () => {};
    nearby.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
    const onPlaces = vi.fn();
    render(<LocationPanel transactions={[]} currency="CAD" onPlaces={onPlaces} />);
    fireEvent.change(screen.getByLabelText('City or postal code'), { target: { value: 'Toronto' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText(/Search cancelled/)).toBeInTheDocument();
    expect(screen.getByLabelText('Nearby place type')).not.toBeDisabled();
    answer({ places: [{ id: 'n1', name: 'Late Grocer', kind: 'groceries', lat: 43.65, lon: -79.38, distanceKm: 0.4, usuallyCheaper: false, url: 'https://www.openstreetmap.org/node/1' }], error: null });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText('Late Grocer')).toBeNull();
  });

});
