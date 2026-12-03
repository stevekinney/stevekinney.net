---
title: Streaming SSR Optimization
description: >-
  Master React 18+ streaming SSR. Optimize TTFB, implement progressive
  hydration, and deliver instant page loads.
---

Traditional Server-Side Rendering forces users to wait for the entire page to be generated before receiving any HTML. With 10,000 products to render, users stare at a blank screen while your server crunches through data. Streaming SSR changes this: it sends HTML as soon as it's ready, piece by piece, creating the perception of instant loading even when the full page takes time to generate.

React 18's streaming capabilities transform slow SSR from a liability into a competitive advantage. Users see above-the-fold content immediately while below-the-fold sections stream in progressively. The result? Dramatically improved Time to First Byte (TTFB), better Core Web Vitals scores, and users who stay engaged instead of bouncing to faster competitors.

## Understanding Streaming SSR

Traditional SSR is synchronous—the server must complete the entire page before sending any HTML:

```tsx
// Traditional SSR - All or nothing approach
app.get('/', async (req, res) => {
  // Server waits for ALL data before rendering
  const user = await fetchUser();
  const posts = await fetchPosts(); // Slow database query
  const comments = await fetchComments(); // Even slower
  const recommendations = await fetchRecommendations(); // Slowest

  // Only now can we render and send HTML
  const html = renderToString(
    <App user={user} posts={posts} comments={comments} recommendations={recommendations} />,
  );

  res.send(`
    <!DOCTYPE html>
    <html>
      <head>...</head>
      <body>
        <div id="root">${html}</div>
      </body>
    </html>
  `);
});

// Result: TTFB waits on the slowest query, blank screen for users
```

Streaming SSR breaks this bottleneck by sending HTML incrementally:

```tsx
// Streaming SSR - Progressive HTML delivery
import { renderToPipeableStream } from 'react-dom/server';

app.get('/', (req, res) => {
  let didError = false;

  // Start rendering immediately
  const { pipe } = renderToPipeableStream(<App />, {
    bootstrapScripts: ['/client.js'],
    onShellReady() {
      // Send initial HTML shell immediately
      res.statusCode = didError ? 500 : 200;
      res.setHeader('Content-Type', 'text/html');
      pipe(res);
    },
    onShellError(error) {
      // The shell itself failed, so nothing has been sent yet
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/html');
      res.send('<h1>Something went wrong</h1>');
    },
    onError(error) {
      // Fires for every error, including recoverable ones inside Suspense boundaries
      didError = true;
      console.error('Streaming error:', error);
    },
  });
});

// Result: the shell goes out as soon as it renders, not after the slowest query
```

> [!WARNING]
> Don't end the response in `onError`. It fires for every server error—including ones inside a `Suspense` boundary that React recovers from by retrying on the client—and by then the shell may already be streaming. Use it for logging and for tracking a status flag. The "nothing rendered at all" case is `onShellError`.

## Implementing Streaming SSR

### Basic Streaming Setup

```tsx
// server/streaming-ssr.tsx
import { renderToPipeableStream } from 'react-dom/server';

const ABORT_DELAY = 10000;

// Express.js integration
app.get('*', (req, res) => {
  let didError = false;

  // A fresh data context for every request (built in "Data Fetching for Streaming")
  const streamingData = createStreamingData(req);

  const { pipe, abort } = renderToPipeableStream(
    <StreamingDataContext value={streamingData}>
      <Html>
        <Head>
          <title>Streaming SSR App</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </Head>
        <Body>
          <App url={req.url} />
        </Body>
      </Html>
    </StreamingDataContext>,
    {
      bootstrapScripts: ['/build/client.js'],

      onShellReady() {
        // Shell (everything outside Suspense boundaries) is ready - start streaming
        res.statusCode = didError ? 500 : 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        pipe(res);
      },

      onShellError(error) {
        // Critical shell error - nothing was sent, so send a fallback document.
        // This could also be an alternative shell that renders the app on the client only.
        res.statusCode = 500;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send('<h1>Something went wrong</h1>');
      },

      onAllReady() {
        // All Suspense boundaries resolved - a good place to record timing
      },

      onError(error) {
        // Log and remember that something failed; React keeps streaming
        didError = true;
        console.error('Streaming SSR error:', error);
      },
    },
  );

  // Stop waiting on slow boundaries: React flushes their fallbacks
  // and renders the rest on the client
  setTimeout(() => abort(), ABORT_DELAY);
});
```

`pipe` expects a real Node.js `Writable` such as Express's `res`—React subscribes to its stream events (like `drain`), so don't hand it a look-alike object. On runtimes built around Web Streams, use `renderToReadableStream` instead; it resolves to a `ReadableStream` you can pass straight to a `Response`.

### `Suspense` Boundaries for Streaming

```tsx
// components/StreamingApp.tsx
import { Suspense, lazy } from 'react';

// Code-split below-the-fold components. `lazy` only splits the code—what makes
// these boundaries stream is each component suspending while its data loads.
const UserProfile = lazy(() => import('./UserProfile'));
const ProductRecommendations = lazy(() => import('./ProductRecommendations'));
const RecentActivity = lazy(() => import('./RecentActivity'));

// Skeleton components for loading states
function UserProfileSkeleton() {
  return (
    <div className="user-profile-skeleton">
      <div className="skeleton avatar" style={{ width: 80, height: 80, borderRadius: '50%' }} />
      <div className="skeleton-content">
        <div className="skeleton name" style={{ width: 160, height: 24, marginBottom: 8 }} />
        <div className="skeleton email" style={{ width: 200, height: 16, marginBottom: 4 }} />
        <div className="skeleton role" style={{ width: 120, height: 16 }} />
      </div>
    </div>
  );
}

function ProductRecommendationsSkeleton() {
  return (
    <div className="recommendations-skeleton">
      <h3>Recommended for you</h3>
      <div className="product-grid">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="product-skeleton">
            <div className="skeleton product-image" style={{ width: '100%', height: 200 }} />
            <div
              className="skeleton product-title"
              style={{ width: '80%', height: 16, margin: '8px 0' }}
            />
            <div className="skeleton product-price" style={{ width: '40%', height: 20 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function StreamingApp() {
  return (
    <div className="app">
      {/* Immediate content - no Suspense needed */}
      <Header />
      <Navigation />

      {/* Above-the-fold content that's fast to load */}
      <main className="main-content">
        <section className="hero">
          <h1>Welcome to Our Store</h1>
          <p>Discover amazing products</p>
        </section>

        {/* First streaming boundary - user-specific data */}
        <aside className="sidebar">
          <Suspense fallback={<UserProfileSkeleton />}>
            <UserProfile />
          </Suspense>
        </aside>

        {/* Second streaming boundary - slow product recommendations */}
        <section className="recommendations">
          <Suspense fallback={<ProductRecommendationsSkeleton />}>
            <ProductRecommendations />
          </Suspense>
        </section>

        {/* Third streaming boundary - non-critical activity feed */}
        <section className="activity-feed">
          <Suspense fallback={<div className="loading-spinner">Loading recent activity...</div>}>
            <RecentActivity />
          </Suspense>
        </section>
      </main>

      <Footer />
    </div>
  );
}
```

### Data Fetching for Streaming

```tsx
// utils/streaming-data.tsx
import { createContext, use } from 'react';

interface StreamingData {
  // Promises for this render, keyed by API path
  cache: Map<string, Promise<unknown>>;
  // Server: calls the API with this request's cookies. Client: a plain fetch.
  fetchJson: (path: string) => Promise<unknown>;
}

export const StreamingDataContext = createContext<StreamingData | null>(null);

/**
 * Suspend component rendering until data is available
 * Integrates with React's streaming SSR
 */
export function useStreamingData<T>(path: string): T {
  const streamingData = use(StreamingDataContext);
  if (!streamingData) throw new Error('Missing StreamingDataContext');

  let promise = streamingData.cache.get(path);

  if (!promise) {
    promise = streamingData.fetchJson(path);
    streamingData.cache.set(path, promise);
  }

  // Suspends while pending, returns the value once fulfilled, and throws
  // to the nearest error boundary if the request failed
  return use(promise) as T;
}

// React components that use streaming data
function UserProfile() {
  // This will suspend until user data is available
  const user = useStreamingData<User>('/api/user/current');

  return (
    <div className="user-profile">
      <img src={user.avatar} alt={`${user.name} avatar`} />
      <div>
        <h3>{user.name}</h3>
        <p>{user.email}</p>
        <span className="role">{user.role}</span>
      </div>
    </div>
  );
}

function ProductRecommendations() {
  // Suspend until the (slow) recommendations are loaded
  const recommendations = useStreamingData<Product[]>('/api/recommendations');

  return (
    <div className="recommendations">
      <h3>Recommended for you</h3>
      <div className="product-grid">
        {recommendations.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
    </div>
  );
}
```

The cache has to be created once per request. A module-level `Map` on the server outlives the request, so the first visitor's `/api/user/current` response would be rendered for everyone who came after:

```tsx
// server: called from inside the request handler
import type { Request } from 'express';

function createStreamingData(req: Request): StreamingData {
  return {
    cache: new Map(), // ✅ A fresh cache for every request
    fetchJson: async (path) => {
      const response = await fetch(new URL(path, API_ORIGIN), {
        headers: { cookie: req.headers.cookie ?? '' },
      });
      if (!response.ok) throw new Error(`Failed to fetch ${path}`);
      return response.json();
    },
  };
}

const streamingData = createStreamingData(req);

const { pipe } = renderToPipeableStream(
  <StreamingDataContext value={streamingData}>
    <Html>
      <Head>
        <title>Streaming SSR App</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <Body>
        <App url={req.url} />
      </Body>
    </Html>
  </StreamingDataContext>,
  {
    // ...same options as before
  },
);
```

> [!NOTE]
> The browser needs the same provider around the tree it hydrates, with its own cache and a `fetchJson` that calls `fetch` directly. As written, that means each boundary requests its data again while hydrating. Frameworks avoid the second round trip by serializing the server's data into the HTML stream.

```tsx
// Advanced: Streaming with error boundaries
import { Suspense } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

function StreamingErrorBoundary({
  children,
  Fallback,
}: {
  children: React.ReactNode;
  Fallback: React.ComponentType<{ error: Error; resetErrorBoundary: () => void }>;
}) {
  return (
    <ErrorBoundary
      FallbackComponent={Fallback}
      onError={(error, errorInfo) => {
        // Log streaming errors for monitoring
        console.error('Streaming boundary error:', error, errorInfo);

        // Send to error tracking service
        if (typeof window !== 'undefined') {
          // Client-side error tracking
          window.errorTracker?.captureException(error, {
            context: 'streaming-ssr',
            errorInfo,
          });
        }
      }}
    >
      <Suspense fallback={<div>Loading...</div>}>{children}</Suspense>
    </ErrorBoundary>
  );
}
```

## Advanced Streaming Patterns

### Priority-Based Streaming

React doesn't have a per-boundary priority or timeout setting. What you control is what goes in the shell (everything outside a `Suspense` boundary), where the boundaries are, and how long the server waits overall:

```tsx
// Priority-based streaming for optimal user experience
interface StreamingPriority {
  critical: React.ReactNode[]; // Above-the-fold content
  important: React.ReactNode[]; // User-specific data
  nice: React.ReactNode[]; // Recommendations, ads
  background: React.ReactNode[]; // Analytics, tracking
}

function PriorityStreamingApp({ content }: { content: StreamingPriority }) {
  return (
    <div className="app">
      {/* Priority 1: Critical path - no Suspense, so it's part of the shell */}
      {content.critical}

      {/* Priority 2: Important content - streams in as soon as its data resolves */}
      <Suspense fallback={<ImportantContentSkeleton />}>{content.important}</Suspense>

      {/* Priority 3: Nice-to-have - its own boundary, so it never holds up the above */}
      <Suspense fallback={<NiceContentSkeleton />}>{content.nice}</Suspense>

      {/* Priority 4: Background - no visible fallback */}
      <Suspense fallback={null}>{content.background}</Suspense>
    </div>
  );
}

// Server: one time limit for the whole response
const { pipe, abort } = renderToPipeableStream(<PriorityStreamingApp content={content} />, {
  // ...same options as before
});

// After 5 seconds, stop waiting. React flushes the fallbacks for any boundaries
// that are still pending and attempts to render them on the client instead.
setTimeout(() => abort(), 5000);
```

A timer inside a component can't do this job: Effects don't run during server rendering, so a `useEffect`-based timeout never fires on the server.

### Streaming with Real-Time Updates

```tsx
// Combine streaming SSR with real-time updates
function LiveStreamingApp() {
  return (
    <div className="app">
      {/* Static content streams normally */}
      <Header />
      <Navigation />

      {/* Real-time content that updates after hydration */}
      <Suspense fallback={<LiveDataSkeleton />}>
        <LiveDataStream />
      </Suspense>

      {/* Chat component that works during streaming */}
      <Suspense fallback={<ChatSkeleton />}>
        <LiveChat />
      </Suspense>
    </div>
  );
}

function LiveDataStream() {
  const initialData = useStreamingData<LiveData>('/api/live-data');
  const [data, setData] = useState(initialData);

  useEffect(() => {
    // Set up real-time updates after component mounts
    const ws = new WebSocket('/ws/live-data');

    ws.onmessage = (event) => {
      const update = JSON.parse(event.data);
      setData((current) => ({ ...current, ...update }));
    };

    return () => ws.close();
  }, []);

  return (
    <div className="live-data">
      <h2>Live Metrics</h2>
      <div className="metrics">
        <Metric label="Active Users" value={data.activeUsers} />
        <Metric label="Revenue" value={`$${data.revenue.toLocaleString()}`} />
        <Metric label="Orders" value={data.orders} />
      </div>
    </div>
  );
}
```

## Progressive Hydration

Hydration attaches React to the HTML the server already sent, and that's `hydrateRoot`'s job. (`createRoot().render()` would throw the server markup away and render from scratch.) You call it once for the whole document:

```tsx
// client.tsx - progressive hydration for streaming SSR
import { hydrateRoot } from 'react-dom/client';

const streamingData: StreamingData = {
  cache: new Map(),
  fetchJson: async (path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Failed to fetch ${path}`);
    return response.json();
  },
};

hydrateRoot(
  document,
  <StreamingDataContext value={streamingData}>
    <Html>
      <Head>
        <title>Streaming SSR App</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <Body>
        <App url={window.location.pathname + window.location.search} />
      </Body>
    </Html>
  </StreamingDataContext>,
  {
    onRecoverableError(error, errorInfo) {
      // Hydration mismatches and server errors React recovered from end up here
      console.error('Recovered during hydration:', error, errorInfo.componentStack);
    },
  },
);
```

The progressive part comes from the same `Suspense` boundaries you used for streaming—you don't need a hand-rolled hydration scheduler:

- **The shell hydrates first.** Everything outside a `Suspense` boundary hydrates as soon as the client bundle runs.
- **Each boundary hydrates on its own.** React works through them in tree order, with small gaps between them so the browser can handle events.
- **Code-split boundaries don't block the rest.** A boundary whose content is behind `lazy()` hydrates when its chunk arrives; everything else carries on without it.
- **Interaction jumps the queue.** If someone clicks inside a boundary that hasn't hydrated yet, React hydrates that boundary first.

```tsx
const Recommendations = lazy(() => import('./Recommendations'));

function App({ url }: { url: string }) {
  return (
    <>
      {/* Shell - hydrates first */}
      <Header />
      <Navigation url={url} />

      {/* Hydrates independently, once its code has loaded */}
      <Suspense fallback={<ProductRecommendationsSkeleton />}>
        <Recommendations />
      </Suspense>

      <Suspense fallback={null}>
        <Footer />
      </Suspense>
    </>
  );
}
```

See [Selective Hydration](./selective-hydration-react-19.md) for more on how React orders this work.

## Performance Optimization

### Streaming Performance Monitoring

```tsx
// Monitor streaming SSR performance
class StreamingPerformanceMonitor {
  private metrics = {
    ttfb: 0,
    firstChunkTime: 0,
    shellReadyTime: 0,
    fullPageTime: 0,
    hydrationTime: 0,
    chunkCount: 0,
    errors: 0,
  };

  constructor() {
    this.setupPerformanceObservers();
  }

  private setupPerformanceObservers() {
    // Monitor navigation timing for TTFB
    window.addEventListener('load', () => {
      const navigation = performance.getEntriesByType(
        'navigation',
      )[0] as PerformanceNavigationTiming;

      // TTFB is measured from the start of the navigation, so it includes
      // redirects, DNS, and connection setup—not just the request itself
      this.metrics.ttfb = navigation.responseStart;
      this.metrics.fullPageTime = navigation.loadEventStart;

      this.reportMetrics();
    });

    // Monitor streaming-specific events
    window.addEventListener('streaming-shell-ready', (event: CustomEvent) => {
      this.metrics.shellReadyTime = event.detail.timestamp - performance.timeOrigin;
    });

    window.addEventListener('streaming-chunk-received', () => {
      this.metrics.chunkCount++;

      if (this.metrics.chunkCount === 1) {
        this.metrics.firstChunkTime = performance.now();
      }
    });

    window.addEventListener('streaming-hydration-complete', (event: CustomEvent) => {
      this.metrics.hydrationTime = event.detail.duration;
    });

    window.addEventListener('streaming-error', () => {
      this.metrics.errors++;
    });
  }

  reportMetrics() {
    console.table({
      TTFB: `${this.metrics.ttfb.toFixed(2)}ms`,
      'First Chunk': `${this.metrics.firstChunkTime.toFixed(2)}ms`,
      'Shell Ready': `${this.metrics.shellReadyTime.toFixed(2)}ms`,
      'Full Page': `${this.metrics.fullPageTime.toFixed(2)}ms`,
      Hydration: `${this.metrics.hydrationTime.toFixed(2)}ms`,
      Chunks: this.metrics.chunkCount,
      Errors: this.metrics.errors,
    });

    // Send to analytics
    this.sendToAnalytics();
  }

  private sendToAnalytics() {
    if (typeof gtag !== 'undefined') {
      gtag('event', 'streaming_ssr_performance', {
        event_category: 'Performance',
        custom_map: {
          dimension1: this.metrics.ttfb,
          dimension2: this.metrics.shellReadyTime,
          dimension3: this.metrics.hydrationTime,
          metric1: this.metrics.chunkCount,
        },
      });
    }
  }
}

// Server-side performance tracking
class ServerStreamingMonitor {
  trackRequest(
    req: Request,
    streamStats: {
      shellTime: number;
      totalChunks: number;
      errors: number;
    },
  ) {
    console.log(`📊 Streaming SSR Stats for ${req.url}:`);
    console.log(`  Shell rendered in: ${streamStats.shellTime}ms`);
    console.log(`  Total chunks: ${streamStats.totalChunks}`);
    console.log(`  Errors: ${streamStats.errors}`);

    // Log to monitoring service
    this.sendServerMetrics(req.url, streamStats);
  }

  private sendServerMetrics(url: string, stats: any) {
    // Send to application monitoring (e.g., New Relic, DataDog)
    if (process.env.NODE_ENV === 'production') {
      // Example: New Relic custom metrics
      // newrelic.recordMetric('Custom/Streaming/ShellTime', stats.shellTime);
      // newrelic.recordMetric('Custom/Streaming/ChunkCount', stats.totalChunks);
    }
  }
}
```

### Cache-Friendly Streaming

```tsx
// Implement caching for streaming components
class StreamingCache {
  private cache = new Map<
    string,
    {
      data: any;
      timestamp: number;
      ttl: number;
    }
  >();

  /**
   * Cache component data with TTL
   */
  set(key: string, data: any, ttlMs: number = 300000) {
    // 5 minutes default
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl: ttlMs,
    });
  }

  /**
   * Remove a single entry
   */
  delete(key: string) {
    this.cache.delete(key);
  }

  /**
   * Get cached data if still valid
   */
  get(key: string): any | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    const now = Date.now();
    const isExpired = now - entry.timestamp > entry.ttl;

    if (isExpired) {
      this.cache.delete(key);
      return null;
    }

    return entry.data;
  }

  /**
   * Invalidate cache entries by pattern
   */
  invalidatePattern(pattern: RegExp) {
    for (const [key] of this.cache) {
      if (pattern.test(key)) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * Clear expired entries
   */
  cleanup() {
    const now = Date.now();

    for (const [key, entry] of this.cache) {
      const isExpired = now - entry.timestamp > entry.ttl;
      if (isExpired) {
        this.cache.delete(key);
      }
    }
  }
}

// This cache is shared by every request, so only put data in it that is
// the same for every user. Per-user data belongs in the per-request cache.
const sharedCache = new StreamingCache();

// Enhanced data fetching with caching
function useCachedData<T>(key: string, fetcher: () => Promise<T>, ttlMs: number = 300000): T {
  // Cache the promise itself, so concurrent renders share one request
  let promise: Promise<T> | null = sharedCache.get(key);

  if (!promise) {
    promise = fetcher();
    sharedCache.set(key, promise, ttlMs);

    // Keep a failed request briefly so the error reaches the error boundary.
    // Deleting it here would make every retry start a new request and suspend again.
    promise.catch(() => sharedCache.set(key, promise, 5000));
  }

  // Suspend until the promise resolves
  return use(promise);
}

// Cleanup cache periodically
setInterval(() => {
  sharedCache.cleanup();
}, 60000); // Every minute
```

## Edge Cases and Error Handling

### Streaming Error Recovery

You don't write error HTML into the stream yourself. Once `pipe(res)` has been called, React owns the response, and anything you `res.write()` lands in the middle of its markup. There are three cases, and the handlers in "Basic Streaming Setup" already cover them:

- **The shell fails.** `onShellError` fires and nothing has been sent yet, so send a fallback document with a 500 status.
- **A component inside a `Suspense` boundary fails.** React emits that boundary's fallback, gives up on it on the server, and retries it in the browser. If the retry also throws, the nearest error boundary (`StreamingErrorBoundary` above) renders. `onError` on the server and `onRecoverableError` on the client both fire, so do your logging there.
- **A boundary is too slow.** `abort()` flushes the remaining fallbacks and leaves those boundaries to render on the client.

## Testing Streaming SSR

```tsx
// Testing utilities for streaming SSR
class StreamingSSRTester {
  async testStreamingResponse(url: string): Promise<{
    ttfb: number;
    firstChunk: number;
    totalTime: number;
    chunkCount: number;
  }> {
    const startTime = performance.now();
    let firstChunkTime = 0;
    let chunkCount = 0;

    return new Promise((resolve, reject) => {
      fetch(url)
        .then((response) => {
          const ttfb = performance.now() - startTime;

          if (!response.body) {
            throw new Error('No response body');
          }

          const reader = response.body.getReader();

          function readChunk(): Promise<void> {
            return reader.read().then(({ done, value }) => {
              if (done) {
                const totalTime = performance.now() - startTime;

                resolve({
                  ttfb,
                  firstChunk: firstChunkTime,
                  totalTime,
                  chunkCount,
                });

                return;
              }

              chunkCount++;

              if (chunkCount === 1) {
                firstChunkTime = performance.now() - startTime;
              }

              return readChunk();
            });
          }

          return readChunk();
        })
        .catch(reject);
    });
  }

  async runStreamingTests() {
    const testUrls = ['/', '/dashboard', '/profile', '/products'];

    const results = await Promise.all(
      testUrls.map(async (url) => {
        const result = await this.testStreamingResponse(url);
        return { url, ...result };
      }),
    );

    console.log('🔬 Streaming SSR Test Results:');
    console.table(
      results.map((r) => ({
        URL: r.url,
        TTFB: `${r.ttfb.toFixed(2)}ms`,
        'First Chunk': `${r.firstChunk.toFixed(2)}ms`,
        'Total Time': `${r.totalTime.toFixed(2)}ms`,
        Chunks: r.chunkCount,
      })),
    );

    return results;
  }
}

// Integration with testing framework
describe('Streaming SSR', () => {
  const tester = new StreamingSSRTester();

  it('should achieve good TTFB performance', async () => {
    const results = await tester.testStreamingResponse('/');

    expect(results.ttfb).toBeLessThan(200); // Under 200ms TTFB
    expect(results.firstChunk).toBeLessThan(500); // First chunk within 500ms
  });

  it('should stream content progressively', async () => {
    const results = await tester.testStreamingResponse('/dashboard');

    expect(results.chunkCount).toBeGreaterThan(1); // Multiple chunks
    expect(results.firstChunk).toBeLessThan(results.totalTime); // Progressive loading
  });
});
```
