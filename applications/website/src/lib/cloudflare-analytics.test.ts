import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

import { ANALYTICS_SCRIPT_ORIGIN } from '@stevekinney/utilities/response-headers';

import CloudflareAnalytics from '$lib/components/cloudflare-analytics.svelte';

/** Built from the Content Security Policy's host, so the component cannot drift from it. */
const beaconScript = `${ANALYTICS_SCRIPT_ORIGIN}/beacon.min.js`;

/** The beacon reads its configuration as JSON from the attribute the browser has unescaped. */
const readBeaconConfiguration = (head: string): unknown => {
  const attribute = /data-cf-beacon="([^"]*)"/.exec(head)?.[1];
  if (attribute === undefined) throw new Error('The head has no data-cf-beacon attribute.');
  return JSON.parse(attribute.replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
};

describe('Cloudflare analytics', () => {
  it('renders the deferred beacon with the site token', () => {
    const { head } = render(CloudflareAnalytics, { props: { token: 'site-token-123' } });

    expect(head).toContain(`src="${beaconScript}"`);
    expect(head).toMatch(/<script\s+defer/);
    expect(readBeaconConfiguration(head)).toEqual({ token: 'site-token-123' });
  });

  it('renders nothing when the token is empty', () => {
    const { head } = render(CloudflareAnalytics, { props: { token: '' } });

    expect(head).not.toContain('<script');
    expect(head).not.toContain('cloudflareinsights');
  });

  it('takes the token from the build when none is passed', () => {
    const { head } = render(CloudflareAnalytics);

    if (__CLOUDFLARE_ANALYTICS_TOKEN__) {
      expect(readBeaconConfiguration(head)).toEqual({ token: __CLOUDFLARE_ANALYTICS_TOKEN__ });
    } else {
      expect(head).not.toContain('cloudflareinsights');
    }
  });
});
