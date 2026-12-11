// Extra protection on every page (PP-010). The host already sends HSTS, nosniff and a referrer policy.
// - frame-ancestors: only this site and Lovable's editor/preview may show the app in a frame
//   (stops clickjacking). A full script CSP is left out: the host injects its own scripts.
// - Permissions-Policy: no camera, microphone, payment or USB; location only for this site's
//   own "Use my current location" button.
const frameAncestors = "frame-ancestors 'self' https://lovable.dev https://*.lovable.dev https://*.lovable.app https://*.lovableproject.com";
const permissions = 'camera=(), microphone=(), payment=(), usb=(), geolocation=(self)';

export function withSecurityHeaders(response: Response): Response {
  if (!(response.headers.get('content-type') ?? '').includes('text/html')) return response;
  const headers = new Headers(response.headers);
  if (!headers.has('content-security-policy')) headers.set('content-security-policy', frameAncestors);
  if (!headers.has('permissions-policy')) headers.set('permissions-policy', permissions);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
