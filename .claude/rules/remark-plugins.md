---
paths:
  - 'packages/markdown/**'
  - '**/remark-*'
  - '**/rehype-*'
---

# Remark/Unified Plugin Development

mdsvex/remark/rehype transforms live in `packages/markdown/` (`@stevekinney/markdown`). Svelte config and content-pipeline scripts consume them via subpath exports like `@stevekinney/markdown/remark-fix-urls`.

When developing remark or unified plugins:

- **Don't discard regex capture groups**: When extracting data from patterns with multiple capture groups, ensure all relevant groups are used. Explicitly naming unused groups (e.g., `const [, variant, foldIndicator, title] = match`) makes intent clear and prevents accidental omission.

- **Preserve existing component semantics**: When migrating or refactoring plugins, check how the output was consumed by existing components. Features like foldable callouts (`+`/`-` indicators) or other interactive behaviors need to be preserved via data attributes or native elements.

- **Use data attributes for component integration**: Set semantic attributes (e.g., the `data-callout` and `data-collapsible` attributes and native `open` that `rehype-callouts` emits) rather than baking behavior into class names. This allows Svelte components to respond to the attributes appropriately.

- **Test edge cases in content**: Search the content directory for real-world usage patterns (e.g., `grep -r '\[!.*\]-'`) before assuming a feature isn't used. Existing content often uses features that aren't immediately obvious.

- **Escape Svelte delimiters in emitted HTML**: When a remark plugin emits `type: 'html'` nodes, mdsvex compiles them as Svelte template markup. Curly braces (`{`, `}`) and backticks (`` ` ``) must be escaped as HTML entities (`&#123;`, `&#125;`, `&#96;`) to prevent Svelte from interpreting them as expressions. Use the same `escapeSvelte`-style replacement the highlighter in `applications/website/src/lib/code-block.ts` uses.
