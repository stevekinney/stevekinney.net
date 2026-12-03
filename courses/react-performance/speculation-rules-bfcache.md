---
title: Speculation Rules & bfcache Optimization
description: >-
  Implement instant navigation with Speculation Rules API and optimize for
  back/forward cache in React applications
---

You click a link. The page loads instantly. You hit the back button. The previous page appears immediately, exactly as you left it. No spinners, no re-rendering, no waiting. This isn't magic—it's what happens when you properly leverage the Speculation Rules API and the back/forward cache (bfcache).

Most React apps break these powerful browser features without even knowing it. They prevent bfcache with careless event listeners. They ignore speculation rules that could prerender entire pages. They treat navigation like it's 2010, making users wait for every single page transition.

Let's fix that. Let's build React apps that navigate so fast, users think they're using a native app.

## Understanding Speculation Rules API

> [!NOTE]
> Speculation rules work on _document_ navigations—a full page load of another URL. That makes them a fit for multi-page setups: server-rendered or statically generated React pages, a marketing site that links into your app, or separate apps living under one domain. A client-side route change in React Router isn't a document navigation, so there's nothing for the browser to prerender or activate. Inside a single-page app, use your router's own prefetching for route code and data instead.

The Speculation Rules API lets you tell the browser which pages to prerender or prefetch:

```typescript
interface SpeculationRules {
  prerender?: Rule[];
  prefetch?: Rule[];
}

interface Rule {
  source: 'list' | 'document';
  urls?: string[];
  where?: DocumentRule;
  eagerness?: 'immediate' | 'eager' | 'moderate' | 'conservative';
  requires?: string[];
}

// Basic implementation
const addSpeculationRules = (rules: SpeculationRules) => {
  if (!HTMLScriptElement.supports?.('speculationrules')) {
    console.warn('Speculation Rules API not supported');
    return;
  }

  const script = document.createElement('script');
  script.type = 'speculationrules';
  script.textContent = JSON.stringify(rules);
  document.head.appendChild(script);
};
```

## Implementing Smart Speculation

### Static Speculation Rules

Define rules for common navigation patterns. (If the rules never change, you can also put the same JSON directly in a `<script type="speculationrules">` tag in your server-rendered HTML.)

```typescript
const StaticSpeculation: React.FC = () => {
  useEffect(() => {
    // Only add rules if API is supported
    if (!HTMLScriptElement.supports?.('speculationrules')) {
      return;
    }

    const rules = {
      prerender: [
        {
          source: 'list',
          urls: ['/dashboard', '/profile'],
          eagerness: 'moderate',
        },
      ],
      prefetch: [
        {
          source: 'document',
          where: {
            and: [
              { href_matches: '/*' },
              { not: { href_matches: '/logout' } },
              { not: { href_matches: '/api/*' } },
            ],
          },
          eagerness: 'conservative',
        },
      ],
    };

    const script = document.createElement('script');
    script.type = 'speculationrules';
    script.textContent = JSON.stringify(rules);
    document.head.appendChild(script);

    return () => {
      script.remove();
    };
  }, []);

  return null;
};
```

### Dynamic Speculation Based on User Behavior

Predict and prerender based on user patterns:

```typescript
type NavigationPatterns = Record<string, Record<string, number>>;

const STORAGE_KEY = 'navigationPatterns';

// Every navigation is a fresh page load, so the counts live in localStorage
class NavigationPredictor {
  private patterns: NavigationPatterns;

  constructor() {
    try {
      this.patterns = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    } catch {
      this.patterns = {};
    }
  }

  recordNavigation(from: string, to: string) {
    const destinations = (this.patterns[from] ??= {});
    destinations[to] = (destinations[to] ?? 0) + 1;

    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.patterns));
  }

  predictNext(currentPage: string, threshold: number = 0.3): string[] {
    const destinations = Object.entries(this.patterns[currentPage] ?? {});
    const total = destinations.reduce((sum, [, count]) => sum + count, 0);

    return destinations
      .filter(([, count]) => count / total >= threshold)
      .sort((a, b) => b[1] - a[1])
      .map(([url]) => url);
  }
}

const isPrerendering = (): boolean =>
  (document as Document & { prerendering?: boolean }).prerendering === true;

// Runs once per page load
const usePredictiveSpeculation = () => {
  const [speculating, setSpeculating] = useState<string[]>([]);

  useEffect(() => {
    let script: HTMLScriptElement | undefined;

    const run = () => {
      const predictor = new NavigationPredictor();
      const currentPath = window.location.pathname;

      // Record navigation
      const previousPath = sessionStorage.getItem('previousPath');
      if (previousPath && previousPath !== currentPath) {
        predictor.recordNavigation(previousPath, currentPath);
      }
      sessionStorage.setItem('previousPath', currentPath);

      // Predict next pages
      const predictions = predictor.predictNext(currentPath);

      if (predictions.length === 0 || !HTMLScriptElement.supports?.('speculationrules')) {
        return;
      }

      // List rules default to `immediate` eagerness, which is what we want here
      script = document.createElement('script');
      script.type = 'speculationrules';
      script.textContent = JSON.stringify({
        prerender: [
          {
            source: 'list',
            urls: predictions.slice(0, 2), // Prerender top 2 predictions
          },
        ],
        prefetch: [
          {
            source: 'list',
            urls: predictions.slice(2, 5), // Prefetch next 3
          },
        ],
      });
      document.head.appendChild(script);

      setSpeculating(predictions);
    };

    // If this page is itself being prerendered, nobody has visited it yet—
    // wait until it's actually shown before counting the navigation
    if (isPrerendering()) {
      document.addEventListener('prerenderingchange', run, { once: true });
    } else {
      run();
    }

    return () => {
      document.removeEventListener('prerenderingchange', run);
      script?.remove();
    };
  }, []);

  return { speculating };
};
```

## Back/Forward Cache (bfcache) Optimization

The bfcache stores complete page snapshots for instant back/forward navigation:

### Understanding bfcache Blockers

```typescript
// ❌ Common bfcache blockers
const BfcacheBlocker: React.FC = () => {
  useEffect(() => {
    // Unload event blocks bfcache
    window.addEventListener('unload', () => {
      console.log('Page unloading');
    });

    // An open WebSocket blocks bfcache in some browsers (not Chrome or Safari)
    const ws = new WebSocket('wss://example.com');

    // An open IndexedDB connection can block in some browsers too
    const request = indexedDB.open('mydb');
  }, []);

  return <div>This component can block bfcache!</div>;
};

// ✅ bfcache-friendly implementation
const BfcacheFriendly: React.FC = () => {
  useEffect(() => {
    // Use pagehide instead of unload
    const handlePageHide = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Page might be going into bfcache
        console.log('Page may be entering bfcache');
      }
    };

    // Use pageshow to detect restoration
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Page restored from bfcache
        console.log('Page restored from bfcache');
        // Refresh any stale data
        refreshData();
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  return <div>bfcache optimized!</div>;
};
```

### Managing WebSocket Connections

Some browsers won't cache a page that still has an open WebSocket, so close the connection when the page is hidden and reconnect when it's restored:

```typescript
const useBfcacheWebSocket = (url: string) => {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    wsRef.current = new WebSocket(url);
    wsRef.current.onopen = () => setConnected(true);
    wsRef.current.onclose = () => setConnected(false);
  }, [url]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setConnected(false);
  }, []);

  useEffect(() => {
    connect();

    // Handle bfcache events
    const handlePageHide = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Entering bfcache - close connection
        disconnect();
      }
    };

    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Restored from bfcache - reconnect
        connect();
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      disconnect();
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [connect, disconnect]);

  return { connected, reconnect: connect };
};
```

### Handling Timers and Stale Data

You don't need to stop your timers to stay eligible—browsers pause pending timers and unresolved promises for pages in bfcache and resume them on restore. What you do need to handle is staleness: a restored page shows exactly what it showed when the user left, however long ago that was. Refresh on `pageshow`:

```typescript
const useBfcacheRestore = (onRestore: () => void) => {
  const savedCallback = useRef(onRestore);

  useEffect(() => {
    savedCallback.current = onRestore;
  }, [onRestore]);

  useEffect(() => {
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        // Restored from bfcache - whatever is on screen may be out of date
        savedCallback.current();
      }
    };

    window.addEventListener('pageshow', handlePageShow);

    return () => {
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);
};
```

Call it with whatever refreshes the component's data—`useBfcacheRestore(refetch)`, for example. Any polling you already have picks back up on its own; this covers the gap right after the restore.

## Testing bfcache Eligibility

You can't reliably detect blockers by poking at the page from JavaScript—listeners added with `addEventListener` aren't visible on `window.onunload`, for one. Ask the browser instead.

In Chrome DevTools, open **Application → Back/forward cache** and click **Run Test**. DevTools navigates away and back, then tells you whether the page was restored and, if not, why.

For real users, the `notRestoredReasons` property on the navigation timing entry reports why a back/forward navigation _couldn't_ use bfcache. It's still experimental, so treat it as a progressive enhancement:

```typescript
// React component for monitoring
const BfcacheMonitor: React.FC = () => {
  const [blockers, setBlockers] = useState<string[]>([]);

  useEffect(() => {
    const [navigation] = performance.getEntriesByType('navigation') as any[];

    // undefined: not supported. null: this wasn't a history navigation.
    const notRestored = navigation?.notRestoredReasons;
    if (!notRestored) return;

    setBlockers((notRestored.reasons ?? []).map((r: { reason: string }) => r.reason));
  }, []);

  if (blockers.length === 0) return null;

  return (
    <div className="bfcache-monitor blocked">
      <h3>bfcache Status: ❌ Blocked on the last back/forward navigation</h3>
      <ul>
        {blockers.map((blocker) => (
          <li key={blocker}>{blocker}</li>
        ))}
      </ul>
    </div>
  );
};
```

This only runs when the page had to be loaded from scratch. When bfcache works, the page is restored as-is, nothing remounts, and you get a `pageshow` event with `persisted` set to `true` instead.

## Monitoring Speculation Success

Track whether speculation is working. A page can tell whether it was prerendered, which is the number you care about.

`document.prerendering`, the `prerenderingchange` event, and `activationStart` are experimental and Chromium-only for now; in other browsers this reports every load as a miss.

```typescript
const isPrerendering = (): boolean =>
  (document as Document & { prerendering?: boolean }).prerendering === true;

// Did this page load come from a prerender?
const wasPrerendered = (): boolean => {
  const [navigation] = performance.getEntriesByType('navigation') as any[];

  return isPrerendering() || navigation?.activationStart > 0;
};

const SpeculationMonitor: React.FC = () => {
  useEffect(() => {
    const report = () => {
      // Send to analytics
      console.log(
        wasPrerendered()
          ? `✅ Speculation hit: ${window.location.pathname}`
          : `❌ Speculation miss: ${window.location.pathname}`,
      );
    };

    // A prerendering page isn't being viewed yet - wait until it's activated
    if (isPrerendering()) {
      document.addEventListener('prerenderingchange', report, { once: true });
      return () => document.removeEventListener('prerenderingchange', report);
    }

    report();
  }, []);

  return null;
};
```

On the server, speculative requests arrive with a `Sec-Purpose: prefetch` header (`prefetch;prerender` for prerenders), so you can count how many speculative loads you're paying for and compare that to the hits.

## Advanced Speculation Patterns

### Viewport-Based Speculation

Speculate on links visible in viewport:

```typescript
const useViewportSpeculation = () => {
  const [visibleLinks, setVisibleLinks] = useState<string[]>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .map((e) => (e.target as HTMLAnchorElement).href)
          .filter((href) => href.startsWith(window.location.origin));

        setVisibleLinks((prev) => [...new Set([...prev, ...visible])]);
      },
      { rootMargin: '50px' },
    );

    document.querySelectorAll('a[href]').forEach((link) => {
      observer.observe(link);
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (visibleLinks.length === 0) return;
    if (!HTMLScriptElement.supports?.('speculationrules')) return;

    const script = document.createElement('script');
    script.type = 'speculationrules';
    script.textContent = JSON.stringify({
      prefetch: [
        {
          source: 'list',
          urls: visibleLinks.slice(0, 10), // Limit to 10
          // No eagerness: list rules default to `immediate`
        },
      ],
    });

    document.head.appendChild(script);

    return () => script.remove();
  }, [visibleLinks]);
};
```

### Time-Based Speculation

Increase speculation eagerness over time:

```typescript
type Eagerness = 'conservative' | 'moderate' | 'eager';

const useProgressiveSpeculation = () => {
  const [eagerness, setEagerness] = useState<Eagerness>('conservative');

  useEffect(() => {
    const moderateTimer = setTimeout(() => setEagerness('moderate'), 3000);
    const eagerTimer = setTimeout(() => setEagerness('eager'), 10000);

    return () => {
      clearTimeout(moderateTimer);
      clearTimeout(eagerTimer);
    };
  }, []);

  // Only swaps the rules when the eagerness actually changes
  useEffect(() => {
    if (!HTMLScriptElement.supports?.('speculationrules')) return;

    const script = document.createElement('script');
    script.type = 'speculationrules';
    script.textContent = JSON.stringify({
      prefetch: [
        {
          source: 'document',
          where: { href_matches: '/*' },
          eagerness,
        },
      ],
    });

    document.head.appendChild(script);

    return () => script.remove();
  }, [eagerness]);
};
```

## Speculation Rules and Client-Side Routing

Speculation rules and a client-side router solve the same problem at different layers, and they don't overlap. When React Router handles a link click, the document never changes, so a prerendered copy of that URL would never be used—and route patterns like `/products/:id` aren't URLs the browser could fetch anyway.

That leaves a simple division of labor:

- **Navigations that load a new document**—between server-rendered pages, from your marketing site into the app, from one app to another on the same origin—are where speculation rules pay off.
- **Navigations inside the single-page app** should lean on the router: prefetch the route's code and data when a link is hovered or scrolled into view.

If your app has both kinds of links, scope the rules to the ones that really are full page loads:

```typescript
const rules = {
  prerender: [
    {
      source: 'document',
      // Only the server-rendered sections, not the SPA's own routes
      where: { href_matches: ['/docs/*', '/blog/*'] },
      eagerness: 'moderate',
    },
  ],
};
```

## Best Practices Checklist

✅ **Enable bfcache:**

- Use pagehide/pageshow instead of unload
- Close connections before caching
- Avoid `Cache-Control: no-store` on pages you want restored
- Clear sensitive data

✅ **Implement smart speculation:**

- Use them for full page loads, not client-side route changes
- Start conservative, increase eagerness
- Base on user behavior patterns
- Respect device capabilities
- Monitor hit rates

✅ **Test thoroughly:**

- Check bfcache eligibility
- Monitor speculation success
- Test on real devices
- Measure actual impact

✅ **Handle edge cases:**

- Reconnect WebSockets on restore
- Refresh stale data
- Update timestamps
- Clear outdated speculation

✅ **Respect resources:**

- Limit concurrent prerenders
- Consider data saver mode
- Adapt to network conditions
- Clean up unused speculation
