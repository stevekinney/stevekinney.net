<script lang="ts">
  import SEO from '$lib/components/seo.svelte';
  import { url } from '$lib/metadata';
  import { privacyIndex } from '$lib/index-pages';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([{ name: privacyIndex.title, url: `${url}/privacy` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<article class="prose dark:prose-invert max-w-3xl">
  <h1>{data.title}</h1>
  <p><em>Last updated December 14, 2026.</em></p>

  <p>
    This policy covers this website, <a href="/">stevekinney.com</a>, and the applications I operate
    that connect to Google services, including my Google Ads API tool. I'm Steve Kinney, and I'm the
    person responsible for both.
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

  <h2>Applications that use Google APIs</h2>
  <p>
    When you sign in to one of my applications with Google, you choose which permissions to grant.
    For the Google Ads API tool, that means access to the Google Ads accounts you manage.
  </p>
  <h3>What the application accesses</h3>
  <ul>
    <li>Your Google account's email address, to identify who signed in.</li>
    <li>
      The Google Ads data you authorize: account structure, campaigns, ad groups, ads, keywords,
      budgets, and performance reports.
    </li>
    <li>The OAuth tokens Google issues, so the application can act on your behalf.</li>
  </ul>
  <h3>How it's used</h3>
  <p>
    The application uses this data only to provide the features you ask for: reporting on, managing,
    and automating your own Google Ads accounts. It doesn't sell the data, doesn't use it for
    advertising, and doesn't share it with anyone except where the law requires it. No person reads
    it unless you ask for help, it's needed for security, or the law requires it.
  </p>
  <p>
    The use and transfer of information received from Google APIs adheres to the <a
      href="https://developers.google.com/terms/api-services-user-data-policy"
      >Google API Services User Data Policy</a
    >, including the Limited Use requirements.
  </p>
  <h3>Storage and deletion</h3>
  <p>
    OAuth tokens are stored encrypted and are used only to call Google's APIs. Ads data is kept only
    as long as a feature needs it. You can revoke the application's access at any time from your <a
      href="https://myaccount.google.com/permissions">Google account's permissions page</a
    >, and you can ask me to delete anything the application holds about you by emailing the address
    below.
  </p>

  <h2>Changes</h2>
  <p>
    If this policy changes, I'll update this page and the date at the top. If a change affects how
    an application uses your Google data, I'll ask for your consent again before it applies.
  </p>

  <h2>Contact</h2>
  <p>
    Questions or deletion requests go to <a href="mailto:hello@stevekinney.net"
      >hello@stevekinney.net</a
    >.
  </p>
</article>
