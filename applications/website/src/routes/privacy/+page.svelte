<script lang="ts">
  import Masthead from '$lib/components/masthead.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import { privacyIndex } from '@stevekinney/utilities/index-pages';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([{ name: privacyIndex.title, url: `${url}/privacy` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title={data.title} />

<article class="prose dark:prose-invert max-w-3xl pt-6 min-[900px]:pt-11">
  <p><em>Last updated December 14, 2026.</em></p>

  <p>
    This policy covers this website, <a href="/">stevekinney.com</a>, and the applications I
    operate. I'm Steve Kinney, and I'm the person responsible for both.
  </p>

  <h2>This website</h2>
  <p>
    This website is a collection of static pages. It has no accounts, sets no cookies of its own,
    and stores nothing about you on a server I run.
  </p>
  <ul>
    <li>
      <strong>Analytics:</strong> Cloudflare Web Analytics counts page views without cookies and without
      identifying individual visitors.
    </li>
    <li>
      <strong>Newsletter:</strong> If you subscribe with the form at the bottom of each page, your
      email address goes to <a href="https://buttondown.com/legal/privacy">Buttondown</a>, which
      sends the newsletter. You can unsubscribe from any issue.
    </li>
    <li>
      <strong>Hosting:</strong> Cloudflare serves the pages and may keep standard request logs, such as
      IP addresses, to operate and protect its network.
    </li>
  </ul>

  <h2>Data from Google APIs</h2>
  <p>
    Some of my applications ask you to sign in with Google. They access only the data covered by the
    permissions you grant, and use it only to provide the features you ask for. They don't sell it,
    use it for advertising, or share it except where the law requires. You can revoke access at any
    time from your <a href="https://myaccount.google.com/permissions"
      >Google account's permissions page</a
    >, and ask me to delete anything an application holds about you by emailing the address below.
  </p>
  <p>
    The use and transfer of information received from Google APIs adheres to the <a
      href="https://developers.google.com/terms/api-services-user-data-policy"
      >Google API Services User Data Policy</a
    >, including the Limited Use requirements.
  </p>

  <h2>Changes</h2>
  <p>
    If this policy changes, I'll update this page and the date at the top. If a change affects how
    an application uses data from Google, I'll ask for your consent again before it applies.
  </p>

  <h2>Contact</h2>
  <p>
    Questions or deletion requests go to <a href="mailto:hello@stevekinney.net"
      >hello@stevekinney.net</a
    >.
  </p>
</article>
