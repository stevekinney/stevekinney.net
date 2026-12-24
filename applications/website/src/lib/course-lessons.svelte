<script lang="ts">
  import type { CourseContentsData } from '@stevekinney/utilities/content-types';

  import { lessonHref } from './lesson-navigation';

  type Props = {
    contents: CourseContentsData;
    courseSlug: string;
    /** The path of the page this is on, to mark the lesson being read. */
    currentPath: string;
    title: string;
  };

  const { contents, courseSlug, currentPath, title }: Props = $props();

  const currentFor = (href: string): 'page' | undefined =>
    href === currentPath ? 'page' : undefined;
</script>

<section id="lessons" aria-labelledby="lessons-heading">
  <h2 id="lessons-heading" class="title-section">{title}</h2>
  <div class="parts">
    {#each contents.section as section, index (index)}
      <section>
        {#if section.title}<h3 class="title">{section.title}</h3>{/if}
        <ul>
          {#each section.item as item (item.href)}
            {@const href = lessonHref(courseSlug, item.href)}
            <li>
              <a {href} aria-current={currentFor(href)}>{item.title}</a>
              {#each item.related ?? [] as related (related.href)}
                {@const relatedHref = lessonHref(courseSlug, related.href)}
                <a class="related" href={relatedHref} aria-current={currentFor(relatedHref)}>
                  {related.title}
                </a>
              {/each}
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</section>

<style>
  #lessons {
    padding-top: 76px;
  }

  h2 {
    padding-bottom: 26px;
  }

  .parts {
    columns: 3;
    column-gap: 56px;
  }

  .parts section {
    padding-bottom: 32px;
    break-inside: avoid;
  }

  h3 {
    padding-bottom: 7px;
    font-size: var(--title-list);
    font-weight: 600;
    line-height: 1.15;
  }

  li {
    padding: 4px 0;
    line-height: 22px;
  }

  a {
    margin-right: 10px;
    overflow-wrap: break-word;
  }

  a:hover {
    text-decoration: underline;
  }

  .related {
    font-size: 14px;
    color: var(--soft);
  }

  a[aria-current] {
    font-weight: 700;
    color: var(--ink);
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }

  @media (max-width: 1199px) {
    .parts {
      columns: 2;
    }
  }

  @media (max-width: 899px) {
    #lessons {
      padding-top: 56px;
    }

    h2 {
      padding-bottom: 20px;
    }

    li {
      padding: 8px 0;
    }
  }

  @media (max-width: 599px) {
    .parts {
      columns: 1;
    }
  }
</style>
