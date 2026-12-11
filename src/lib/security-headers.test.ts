import { describe, expect, it } from 'vitest';
import { withSecurityHeaders } from './security-headers';

describe('Security headers on pages (PP-010)', () => {
  it('stops other sites framing the app but keeps the Lovable editor preview working', async () => {
    const res = withSecurityHeaders(new Response('<html></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain('https://lovable.dev');
    expect(csp).toContain('https://*.lovable.app');
    expect(res.headers.get('permissions-policy')).toBe('camera=(), microphone=(), payment=(), usb=(), geolocation=(self)');
    expect(await res.text()).toBe('<html></html>');
  });
  it('leaves non-page responses and existing policies alone', () => {
    const json = withSecurityHeaders(new Response('{}', { headers: { 'content-type': 'application/json' } }));
    expect(json.headers.get('content-security-policy')).toBeNull();
    const own = withSecurityHeaders(new Response('', { headers: { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'" } }));
    expect(own.headers.get('content-security-policy')).toBe("default-src 'self'");
  });
  it('keeps the status of the response', () => {
    expect(withSecurityHeaders(new Response('x', { status: 404, headers: { 'content-type': 'text/html' } })).status).toBe(404);
  });
});
