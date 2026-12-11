// "Share Pocketplan": the plain site link, with no referral code, tracking or contact upload.
import { siteUrl } from './site';

export const shareText = 'Pocketplan turns your bank statements into a private monthly savings plan. Statements are read on your device.';
type ShareNavigator = { share?: (data: { title: string; text: string; url: string }) => Promise<void>; clipboard?: { writeText: (text: string) => Promise<void> } };

export async function sharePocketplan(nav: ShareNavigator): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (nav.share) {
    try { await nav.share({ title: 'Pocketplan', text: shareText, url: siteUrl }); return 'shared'; }
    catch (error) { if ((error as Error)?.name === 'AbortError') return 'cancelled'; }
  }
  if (!nav.clipboard) return 'failed';
  try { await nav.clipboard.writeText(`${shareText} ${siteUrl}`); return 'copied'; } catch { return 'failed'; }
}
