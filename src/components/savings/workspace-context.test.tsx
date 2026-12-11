import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { AuthContext } from './auth-context';
import { WorkspaceProvider, useWorkspace } from './workspace';
import { useAuth } from './auth';

vi.mock('@tanstack/react-start', async importOriginal => {
  const original = await importOriginal<typeof import('@tanstack/react-start')>();
  return { ...original, useServerFn: (fn: unknown) => fn };
});

afterEach(() => vi.unstubAllGlobals());

function Providers({ children }: { children: ReactNode }) {
  return <AuthContext.Provider value={{ user: null, ready: true, signOut: async () => {} }}>
    <WorkspaceProvider>{children}</WorkspaceProvider>
  </AuthContext.Provider>;
}

describe('Shared savings contexts', () => {
  it('shares the account context with consumers outside its provider module', () => {
    const { result } = renderHook(() => useAuth(), { wrapper: ({ children }) =>
      <AuthContext.Provider value={{ user: null, ready: true, signOut: async () => {} }}>{children}</AuthContext.Provider> });
    expect(result.current.ready).toBe(true);
    expect(result.current.user).toBeNull();
  });

  it('keeps loaded workspace state available when a consumer rerenders', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(`Date,Description,Amount\n2026-0${/2026-(\d+)-/.exec(String(url))?.[1] ?? 9}-01,Groceries,-10.00`)));
    const { result, rerender } = renderHook(() => useWorkspace(), { wrapper: Providers });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.ready).toBe(true);
    // Signed-out visitors start empty (they see the front page) until they choose the sample.
    expect(result.current.transactions).toHaveLength(0);
    await act(async () => { await result.current.loadSamples(); });
    expect(result.current.transactions).toHaveLength(3);
    act(() => result.current.setCurrency('CAD'));
    rerender();
    expect(result.current.currency).toBe('CAD');
    expect(result.current.transactions[0]?.amount).toBe(-1000);
  });
});