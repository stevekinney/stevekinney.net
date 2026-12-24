<script lang="ts">
  const socialLinks = [
    { href: 'https://github.com/stevekinney', label: 'GitHub' },
    { href: 'https://linkedin.com/in/stevekinney', label: 'LinkedIn' },
    { href: 'https://twitter.com/stevekinney', label: 'Twitter' },
    { href: 'https://www.youtube.com/channel/UChXe-1_Jh91Z_CM3ppH39Xg', label: 'YouTube' },
  ];
</script>

<footer>
  <form action="https://buttondown.com/api/emails/embed-subscribe/stevekinney" method="post">
    <label for="newsletter-email">Get new posts and courses by email</label>
    <div>
      <input
        id="newsletter-email"
        type="email"
        name="email"
        autocomplete="email"
        autocapitalize="none"
        spellcheck="false"
        placeholder="you@example.com"
        required
      />
      <button type="submit">Subscribe</button>
    </div>
  </form>

  <nav class="social" aria-label="Social media">
    {#each socialLinks as { href, label } (href)}
      <a {href} rel="me">{label}</a>
    {/each}
  </nav>

  <nav class="legal" aria-label="Legal">
    <a href="/privacy">Privacy</a>
    <a href="/terms">Terms</a>
    <!-- The feed isn't a page, so the router has to leave it to the browser. -->
    <a href="/writing/rss" data-sveltekit-preload-data="false" data-sveltekit-reload>RSS</a>
  </nav>
</footer>

<style>
  footer {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 40px;
    align-items: end;
    justify-content: space-between;
  }

  form {
    display: grid;
    flex: 1 1 380px;
    /* A browser gives an email field a width of its own, and the track must still be able to shrink. */
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }

  label {
    font-weight: 650;
  }

  form div {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  input {
    flex: 1 1 12em;
    min-width: 0;
    min-height: 46px;
    padding: 0 14px;
    background: var(--paper);
    border: 1.5px solid var(--ink);
  }

  input::placeholder {
    color: var(--soft);
    opacity: 1;
  }

  button {
    min-height: 46px;
    padding: 0 20px;
    font-weight: 650;
    color: var(--on-accent);
    cursor: pointer;
    background: var(--accent);
  }

  .social {
    display: flex;
    flex-wrap: wrap;
    gap: 0 24px;
    font-weight: 650;
    line-height: 46px;
  }

  .legal {
    display: flex;
    flex: 1 0 100%;
    flex-wrap: wrap;
    gap: 0 20px;
    font-size: 15px;
    line-height: 32px;
    color: var(--soft);
  }

  a:hover {
    color: var(--accent);
    text-decoration: underline;
  }

  @media (max-width: 420px) {
    button {
      padding: 0 13px;
    }
  }

  /* Here and not in the layout, because the home page places its own. */
  @media print {
    footer {
      display: none;
    }
  }
</style>
