<script lang="ts">
  import Masthead from '$lib/components/masthead.svelte';
  import SEO from '$lib/components/seo.svelte';
  import { url } from '@stevekinney/utilities/metadata';
  import { termsIndex } from '@stevekinney/utilities/index-pages';
  import { buildBreadcrumbSchema } from '$lib/structured-data';

  const { data } = $props();

  const jsonLd = buildBreadcrumbSchema([{ name: termsIndex.title, url: `${url}/terms` }]);
</script>

<SEO title={data.title} description={data.description} {jsonLd} />

<Masthead title={data.title} />

<article class="prose dark:prose-invert max-w-3xl pt-6 min-[900px]:pt-11">
  <p><em>Last updated December 14, 2026.</em></p>

  <p>
    These terms cover this website, <a href="/">stevekinney.com</a>, and the applications I operate,
    including my Google Ads API tool. By using them, you agree to these terms.
  </p>

  <h2>This website</h2>
  <p>
    The writing and course material here are mine unless a page says otherwise. You're welcome to
    read, link to, and quote them with attribution. Code samples are there to be used in your own
    projects. Republishing whole articles or courses needs my permission.
  </p>

  <h2>Applications</h2>
  <ul>
    <li>
      <strong>Your accounts:</strong> You may connect only Google Ads accounts you own or are authorized
      to manage, and you're responsible for the changes you make to them through the application.
    </li>
    <li>
      <strong>Google's terms still apply:</strong> Your use of Google Ads through the application is also
      subject to Google's own terms and policies.
    </li>
    <li>
      <strong>Fair use:</strong> Don't use the application to break the law, to get around Google's limits,
      or to interfere with the service.
    </li>
    <li>
      <strong>Ending access:</strong> You can stop at any time by revoking access in your Google account.
      I may suspend access that breaks these terms.
    </li>
  </ul>
  <p>
    How the application handles your data is described in the <a href="/privacy">privacy policy</a>.
  </p>

  <h2>No warranty</h2>
  <p>
    The website and applications are provided as they are, without warranties of any kind. To the
    extent the law allows, I'm not liable for indirect or consequential losses, including lost ad
    spend or revenue, that come from using them.
  </p>

  <h2>Changes</h2>
  <p>
    I may update these terms. When I do, I'll change the date at the top of this page. Continuing to
    use the website or applications after a change means you accept the new terms.
  </p>

  <h2>Contact</h2>
  <p>
    Questions go to <a href="mailto:hello@stevekinney.net">hello@stevekinney.net</a>.
  </p>
</article>
