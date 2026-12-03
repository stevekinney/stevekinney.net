## stevekinney.net

This repository is a Bun workspace monorepo powered by Turborepo.

### Developing

Start a development server:

```bash
bun dev

# or start the server and open the app in a new browser tab
bun dev --open
```

The website application lives in `applications/website`.

### Building

To create a production version of the site:

```bash
bun run build
```

The build is fully static: `@sveltejs/adapter-static` prerenders every route into `applications/website/build`. No server code runs in production.

### Previewing and deploying

The site is served by Cloudflare as Workers static assets, configured in `applications/website/wrangler.jsonc`.

```bash
# Serve the build the way Cloudflare does
bun run preview

# Build, then upload the static assets
bun run deploy
```

Deploying from your machine uses your `bunx wrangler login` session, or `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` when they are set. Pushes to `main` deploy from CI once the build and integration jobs pass. See [CONTRIBUTING.md](./CONTRIBUTING.md) for the details.
