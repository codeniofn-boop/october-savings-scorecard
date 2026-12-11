import { describe, expect, it, vi } from 'vitest';
import { sharePocketplan, shareText } from './share';
import { siteUrl } from './site';

describe('Share Pocketplan (no tracking)', () => {
  it('uses the phone/browser share sheet with the plain site link', async () => {
    const share = vi.fn(async () => {});
    expect(await sharePocketplan({ share })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Pocketplan', text: shareText, url: siteUrl });
    expect(siteUrl).not.toMatch(/[?#]/);
  });
  it('copies the link when there is no share sheet', async () => {
    const writeText = vi.fn(async () => {});
    expect(await sharePocketplan({ clipboard: { writeText } })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(`${shareText} ${siteUrl}`);
  });
  it('treats closing the share sheet as cancelled, and reports failure when nothing works', async () => {
    const abort = Object.assign(new Error('closed'), { name: 'AbortError' });
    expect(await sharePocketplan({ share: async () => { throw abort; } })).toBe('cancelled');
    expect(await sharePocketplan({})).toBe('failed');
    expect(await sharePocketplan({ clipboard: { writeText: async () => { throw new Error('denied'); } } })).toBe('failed');
  });
});
