import { describe, expect, it } from 'vitest';

import { buildSecurityTxt, securityTxtResponse } from './security-txt';

const expiresOf = (text: string): Date =>
  new Date(text.match(/^Expires: (.+)$/m)?.[1] ?? 'missing');

describe('buildSecurityTxt', () => {
  it('expires 364 days after the day it is built', () => {
    const text = buildSecurityTxt(new Date('2026-12-15T21:25:28Z'));

    expect(expiresOf(text).toISOString()).toBe('2027-12-14T00:00:00.000Z');
  });

  it('writes the same file at any time of the same day', () => {
    expect(buildSecurityTxt(new Date('2026-12-15T00:00:01Z'))).toBe(
      buildSecurityTxt(new Date('2026-12-15T23:59:59Z')),
    );
  });

  it('expires less than a year out and in the future', () => {
    const now = new Date('2030-02-28T10:00:00Z');
    const days = (expiresOf(buildSecurityTxt(now)).getTime() - now.getTime()) / 86_400_000;

    expect(days).toBeGreaterThan(363);
    expect(days).toBeLessThan(365);
  });

  it('keeps the contact, encryption and language fields', () => {
    const text = buildSecurityTxt(new Date('2026-12-15T00:00:00Z'));

    expect(text).toContain('Contact: https://github.com/stevekinney/stevekinney.net/issues');
    expect(text).toContain('Encryption: https://stevekinney.com/pgp-key.txt');
    expect(text).toContain('Preferred-Languages: en');
  });
});

describe('securityTxtResponse', () => {
  it('serves plain text', async () => {
    const response = securityTxtResponse(new Date('2026-12-15T00:00:00Z'));

    expect(response.headers.get('Content-Type')).toContain('text/plain');
    expect(await response.text()).toContain('Expires: 2027-12-14T00:00:00.000Z');
  });
});
