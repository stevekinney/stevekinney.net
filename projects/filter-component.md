---
name: Filter Component
githubUrl: https://github.com/stevekinney/filter-component
productionUrl: https://streak-filter.vercel.app
description: 'A React filter builder where the parent injects a field schema, the user builds readable filter chips, and the component reports one complete filter group after every committed change.'
---

Filter builders have a habit of becoming small query languages with a user interface bolted on afterward. [Filter Component](https://github.com/stevekinney/filter-component) takes the opposite route: the parent injects a field schema, the user builds readable filter chips, and the component reports one complete semantic filter group after every committed change. Fetching, record matching, URL synchronization, and server syntax stay with the parent.

It is built with [React 19](https://react.dev/) and [TypeScript](https://www.typescriptlang.org/), and it leans on the browser's [Popover API](https://developer.mozilla.org/en-US/docs/Web/API/Popover_API) and [CSS Anchor Positioning](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_anchor_positioning) instead of a positioning library. Each commit also hands the parent a fresh [`AbortController`](https://developer.mozilla.org/en-US/docs/Web/API/AbortController), so latest-request cancellation works without teaching the component anything about your data layer.
