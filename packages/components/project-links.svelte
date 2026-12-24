<script lang="ts">
  type Project = {
    slug: string;
    githubUrl: string;
    npmPackages?: string[];
    productionUrl?: string;
    writingPath?: string;
    youtubeUrl?: string;
  };

  type Props = {
    project: Project;
    /** Puts each link on its own line, for the column beside a project's page. */
    stacked?: boolean;
  };

  const { project, stacked = false }: Props = $props();

  /** A package named after its project needs no name of its own. Any other says which it is. */
  const packageLabel = (name: string): string => {
    const unscoped = name.replace(/^@[^/]+\//, '');

    return unscoped === project.slug ? 'npm' : `npm: ${unscoped}`;
  };

  const links = $derived([
    { href: project.githubUrl, label: 'GitHub' },
    ...(project.npmPackages ?? []).map((name) => ({
      href: `https://www.npmjs.com/package/${name}`,
      label: packageLabel(name),
    })),
    ...(project.productionUrl ? [{ href: project.productionUrl, label: 'Website' }] : []),
    ...(project.writingPath ? [{ href: project.writingPath, label: 'Article' }] : []),
    ...(project.youtubeUrl ? [{ href: project.youtubeUrl, label: 'YouTube' }] : []),
  ]);
</script>

<ul class={{ stacked }}>
  {#each links as { href, label } (href)}
    <li><a class="underlined" {href}>{label}</a></li>
  {/each}
</ul>

<style>
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    padding-top: 6px;
    font-size: 15px;
    line-height: 26px;
  }

  a {
    overflow-wrap: anywhere;
  }

  .stacked {
    display: block;
    padding-top: 0;
  }

  @media (max-width: 899px) {
    .stacked {
      display: flex;
    }
  }
</style>
