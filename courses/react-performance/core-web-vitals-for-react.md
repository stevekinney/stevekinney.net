---
title: Core Web Vitals for React Applications
description: >-
  Master LCP, INP, and CLS optimization in React apps. Practical techniques to
  improve user experience and search rankings.
---

Core Web Vitals aren't just Google's latest SEO ranking factor—they're a measurement of real user frustration. That 4-second Largest Contentful Paint means users are staring at a blank screen. The 500ms Interaction to Next Paint means clicks feel broken. The 0.25 Cumulative Layout Shift means content is jumping around like a bouncy castle. For React developers, optimizing these metrics requires understanding how React's rendering behavior affects user experience.

Unlike synthetic performance metrics that vary wildly between testing environments, Core Web Vitals reflect what actual users experience on actual devices with actual network conditions. Master these three metrics—LCP, INP, and CLS—and you'll have users who stay engaged and search engines that love your site.

## Understanding Core Web Vitals

The three Core Web Vitals measure different aspects of user experience:

- **Largest Contentful Paint (LCP)**: How quickly the largest element renders (loading performance)
- **Interaction to Next Paint (INP)**: How quickly the page responds to user interactions (interactivity). INP replaced First Input Delay (FID) as a Core Web Vital in 2024.
- **Cumulative Layout Shift (CLS)**: How much content shifts around during loading (visual stability)

Here's what good scores look like:

```tsx
// Modern measurement with the web-vitals library
import { onCLS, onINP, onLCP } from 'web-vitals';

// Target scores for Core Web Vitals
const goodScores = {
  largestContentfulPaint: 2500, // ≤ 2.5 seconds
  interactionToNextPaint: 200, // ≤ 200ms (replaced FID in 2024)
  cumulativeLayoutShift: 0.1, // ≤ 0.1 (a unitless score)
};

// How to measure in React: call this once when your app starts
function measureWebVitals() {
  onLCP((metric) => {
    console.log('LCP:', metric);
    // Send to your analytics service
    gtag('event', 'web_vitals', {
      event_category: 'Performance',
      event_label: 'LCP',
      value: Math.round(metric.value),
    });
  });

  onINP((metric) => {
    console.log('INP:', metric);
    gtag('event', 'web_vitals', {
      event_category: 'Performance',
      event_label: 'INP',
      value: Math.round(metric.value),
    });
  });

  onCLS((metric) => {
    console.log('CLS:', metric);
    gtag('event', 'web_vitals', {
      event_category: 'Performance',
      event_label: 'CLS',
      value: metric.value,
    });
  });
}
```

> [!TIP]
> Install the [web-vitals](https://github.com/GoogleChrome/web-vitals) library to measure these metrics accurately in production. Don't rely on Lighthouse scores alone—real user data matters more.

## Optimizing Largest Contentful Paint (LCP)

LCP measures when the largest element in the viewport finishes rendering. In React apps, this is often a hero image, heading, or main content block.

### Identifying Your LCP Element

```tsx
// Hook to identify LCP element in development
function useLCPDetection() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;

    let lcpElement: Element | null = null;

    const observer = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const lastEntry = entries[entries.length - 1] as any;

      if (lastEntry && lastEntry.element) {
        // Highlight the LCP element
        if (lcpElement) {
          (lcpElement as HTMLElement).style.outline = '';
        }

        lcpElement = lastEntry.element;
        (lcpElement as HTMLElement).style.outline = '3px solid red';

        console.log('LCP Element:', lcpElement, 'Time:', lastEntry.startTime);
      }
    });

    // `buffered: true` delivers LCP entries from before this effect ran
    observer.observe({ type: 'largest-contentful-paint', buffered: true });

    return () => observer.disconnect();
  }, []);
}

// Use in your main component
function App() {
  useLCPDetection();
  return <YourAppContent />;
}
```

### LCP Optimization Strategies

#### Optimize Critical Path Resources

```tsx
// Hero component optimized for LCP
function OptimizedHero({ title, image, subtitle }: HeroProps) {
  return (
    <section className="hero">
      {/* Preload critical image */}
      <link rel="preload" as="image" href={image.src} />

      {/* Optimize image loading */}
      <img
        src={image.src}
        srcSet={`
          ${image.src_320} 320w,
          ${image.src_640} 640w,
          ${image.src_1280} 1280w
        `}
        sizes="(max-width: 640px) 320px, (max-width: 1280px) 640px, 1280px"
        width={image.width}
        height={image.height}
        alt={image.alt}
        loading="eager" // Don't lazy load LCP images!
        decoding="sync" // Prioritize decoding
        className="hero__image"
      />

      {/* Critical text content */}
      <div className="hero__content">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
    </section>
  );
}

// Don't lazy load your LCP element!
function BadHero() {
  return (
    <section className="hero">
      {/* ❌ Never lazy load the LCP element */}
      <img loading="lazy" src="/hero.jpg" alt="Hero" />
      <h1>Welcome</h1>
    </section>
  );
}

// Resource preloading for critical content
function DocumentHead() {
  return (
    <Head>
      {/* Preload critical resources */}
      <link rel="preload" href="/fonts/primary.woff2" as="font" type="font/woff2" crossOrigin="" />
      <link rel="preload" href="/api/critical-data" as="fetch" crossOrigin="" />
      <link rel="preload" href="/hero-image.jpg" as="image" />

      {/* DNS prefetch for external resources */}
      <link rel="dns-prefetch" href="//fonts.googleapis.com" />
      <link rel="dns-prefetch" href="//cdn.example.com" />
    </Head>
  );
}
```

#### Server-Side Rendering and Streaming

```tsx
// Optimize initial HTML delivery
function StreamingApp() {
  return (
    <Suspense fallback={<HeroSkeleton />}>
      {/* Critical above-the-fold content */}
      <Hero />

      <Suspense fallback={<ContentSkeleton />}>
        {/* Non-critical content can stream later */}
        <MainContent />
      </Suspense>
    </Suspense>
  );
}

// Inline critical CSS for LCP elements
function CriticalCSS() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
        .hero {
          display: block;
          width: 100%;
          min-height: 50vh;
        }
        .hero__image {
          width: 100%;
          height: auto;
          display: block;
        }
        .hero__content h1 {
          font-size: 2.5rem;
          font-weight: 700;
          margin: 0;
        }
      `,
      }}
    />
  );
}
```

#### Image Optimization Techniques

```tsx
// Modern image optimization
function OptimizedImage({ src, alt, ...props }: ImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);

  return (
    <picture>
      {/* Modern formats first */}
      <source srcSet={`${src}.avif`} type="image/avif" />
      <source srcSet={`${src}.webp`} type="image/webp" />

      {/* Fallback */}
      <img
        src={`${src}.jpg`}
        alt={alt}
        loading={props.priority ? 'eager' : 'lazy'}
        decoding={props.priority ? 'sync' : 'async'}
        onLoad={() => setIsLoaded(true)}
        style={{
          opacity: isLoaded ? 1 : 0,
          transition: 'opacity 0.3s ease',
        }}
        {...props}
      />
    </picture>
  );
}

// Next.js Image component is optimized by default
import Image from 'next/image';

function NextjsOptimizedHero() {
  return (
    <div className="hero">
      <Image
        src="/hero.jpg"
        alt="Hero image"
        width={1200}
        height={600}
        priority // This tells Next.js it's the LCP element
        placeholder="blur"
        blurDataURL="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD..." // Base64 blur
      />
    </div>
  );
}
```

## Optimizing Interaction to Next Paint (INP)

INP (which replaces FID) measures the latency of all user interactions throughout the page lifecycle. For React apps, this often means optimizing event handlers and state updates.

### Common INP Problems in React

```tsx
// ❌ Bad: Blocking the main thread with expensive work
function SlowButton({ items }: { items: Item[] }) {
  const handleClick = () => {
    // This blocks the UI thread
    const result = items
      .map((item) => expensiveCalculation(item))
      .sort((a, b) => a.value - b.value)
      .slice(0, 10);

    setResults(result);
  };

  return <button onClick={handleClick}>Process Items</button>;
}

// ✅ Good: Keep the handler cheap and let React render the result at low priority
function ResponsiveButton({ items }: { items: Item[] }) {
  const [showResults, setShowResults] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleClick = () => {
    // Only a cheap state update goes in here—React runs this callback immediately
    startTransition(() => {
      setShowResults(true);
    });
  };

  return (
    <>
      <button onClick={handleClick} disabled={isPending}>
        {isPending ? 'Processing...' : 'Process Items'}
      </button>
      {showResults && <TopResults items={items} />}
    </>
  );
}

// The expensive work happens while React renders the transition, not inside the click handler
function TopResults({ items }: { items: Item[] }) {
  const results = useMemo(
    () =>
      items
        .map((item) => expensiveCalculation(item))
        .sort((a, b) => a.value - b.value)
        .slice(0, 10),
    [items],
  );

  return <ResultsList results={results} />;
}
```

> [!WARNING]
> `startTransition` doesn't defer the code inside its callback—React calls that function immediately. What becomes low priority is the _render_ caused by the state updates you make in there. So keep the callback to a cheap `setState` and do the heavy lifting during that render. And a single calculation that takes hundreds of milliseconds is still one long task whenever it runs—chunk it or move it to a worker, as shown below.

### Advanced INP Optimization

```tsx
// Time slicing for large lists
function useTimeSlicing<T>(items: T[], processItem: (item: T) => any, chunkSize = 50) {
  const [results, setResults] = useState<any[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);

  const processChunk = useCallback(
    async (startIndex: number) => {
      const endIndex = Math.min(startIndex + chunkSize, items.length);
      const chunk = items.slice(startIndex, endIndex);

      // Process chunk
      const chunkResults = chunk.map(processItem);

      // Update state
      setResults((prev) => [...prev, ...chunkResults]);

      // Continue processing if there are more items
      if (endIndex < items.length) {
        // Yield control back to browser
        await new Promise((resolve) => setTimeout(resolve, 0));
        return processChunk(endIndex);
      } else {
        setIsProcessing(false);
      }
    },
    [items, processItem, chunkSize],
  );

  const startProcessing = useCallback(() => {
    setResults([]);
    setIsProcessing(true);
    processChunk(0);
  }, [processChunk]);

  return { results, isProcessing, startProcessing };
}

// Usage
function TimeSlicedList({ items }: { items: Item[] }) {
  const { results, isProcessing, startProcessing } = useTimeSlicing(
    items,
    (item) => ({ ...item, processed: true }),
    100, // Process 100 items at a time
  );

  return (
    <div>
      <button onClick={startProcessing} disabled={isProcessing}>
        {isProcessing ? 'Processing...' : 'Process All Items'}
      </button>
      <div>
        {results.map((item) => (
          <div key={item.id}>{item.name}</div>
        ))}
      </div>
    </div>
  );
}

// Web Workers for CPU-intensive tasks
function useWebWorkerTask<T, R>(workerScript: string) {
  const [result, setResult] = useState<R | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const executeTask = useCallback(
    async (data: T): Promise<R> => {
      return new Promise((resolve, reject) => {
        setIsLoading(true);
        setError(null);

        const worker = new Worker(workerScript);

        worker.onmessage = (event) => {
          setResult(event.data);
          setIsLoading(false);
          resolve(event.data);
          worker.terminate();
        };

        worker.onerror = (error) => {
          setError(new Error(error.message));
          setIsLoading(false);
          reject(error);
          worker.terminate();
        };

        worker.postMessage(data);
      });
    },
    [workerScript],
  );

  return { result, isLoading, error, executeTask };
}

// Web Worker script (worker.js)
/*
self.onmessage = function(e) {
  const data = e.data;

  // Perform expensive calculation
  const result = data.map(item => {
    // CPU-intensive work here
    return processItem(item);
  });

  self.postMessage(result);
};
*/
```

### Optimizing Event Handlers

```tsx
// Debounce frequent events
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

// Optimized search input
function SearchInput({ onSearch }: { onSearch: (query: string) => void }) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);

  useEffect(() => {
    onSearch(debouncedQuery);
  }, [debouncedQuery, onSearch]);

  return <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search..." />;
}

// Throttle scroll events
function useThrottle<T extends (...args: any[]) => any>(callback: T, delay: number): T {
  const [shouldWait, setShouldWait] = useState(false);

  return useCallback(
    ((...args: Parameters<T>) => {
      if (shouldWait) return;

      callback(...args);
      setShouldWait(true);

      setTimeout(() => {
        setShouldWait(false);
      }, delay);
    }) as T,
    [callback, delay, shouldWait],
  );
}
```

## Optimizing Cumulative Layout Shift (CLS)

CLS measures how much content shifts around during loading. React's dynamic rendering can easily cause layout shifts if not handled carefully.

### Common CLS Problems

```tsx
// ❌ Bad: Images without dimensions cause layout shift
function BadImageGallery({ images }: { images: Image[] }) {
  return (
    <div className="gallery">
      {images.map((image) => (
        <img key={image.id} src={image.url} alt={image.alt} />
      ))}
    </div>
  );
}

// ✅ Good: Always specify image dimensions
function GoodImageGallery({ images }: { images: Image[] }) {
  return (
    <div className="gallery">
      {images.map((image) => (
        <div
          key={image.id}
          className="image-container"
          style={{
            aspectRatio: `${image.width} / ${image.height}`,
          }}
        >
          <img
            src={image.url}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading="lazy"
          />
        </div>
      ))}
    </div>
  );
}
```

### Skeleton Loading Patterns

```tsx
// Skeleton component that matches final content size
function UserCardSkeleton() {
  return (
    <div className="user-card" aria-hidden="true">
      <div className="skeleton avatar" style={{ width: 48, height: 48, borderRadius: '50%' }} />
      <div className="skeleton-content">
        <div className="skeleton name" style={{ width: 120, height: 16 }} />
        <div className="skeleton email" style={{ width: 180, height: 14 }} />
        <div className="skeleton role" style={{ width: 80, height: 12 }} />
      </div>
    </div>
  );
}

// CSS for skeleton animations
const skeletonStyles = `
.skeleton {
  background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%);
  background-size: 200% 100%;
  animation: loading 1.5s infinite;
  border-radius: 4px;
}

@keyframes loading {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
`;

// Component that prevents layout shift
function UserCard({ user }: { user: User | null }) {
  if (!user) {
    return <UserCardSkeleton />;
  }

  return (
    <div className="user-card">
      <img
        src={user.avatar}
        alt={`${user.name} avatar`}
        width={48}
        height={48}
        className="avatar"
      />
      <div className="user-content">
        <h3 className="name">{user.name}</h3>
        <p className="email">{user.email}</p>
        <span className="role">{user.role}</span>
      </div>
    </div>
  );
}
```

### Font Loading Optimization

```tsx
// Prevent font swap layout shifts
function FontOptimization() {
  return (
    <Head>
      {/* Preload critical fonts */}
      <link
        rel="preload"
        href="/fonts/inter-var.woff2"
        as="font"
        type="font/woff2"
        crossOrigin=""
      />

      {/* Font CSS with swap strategy */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
          @font-face {
            font-family: 'Inter';
            src: url('/fonts/inter-var.woff2') format('woff2');
            font-weight: 100 900;
            font-style: normal;
            font-display: swap; /* Use fallback font until custom font loads */
          }

          /* Size-adjust to match fallback font */
          @font-face {
            font-family: 'Inter Fallback';
            src: local('Arial');
            size-adjust: 107%; /* Adjust based on font metrics */
          }

          body {
            font-family: 'Inter', 'Inter Fallback', -apple-system, BlinkMacSystemFont, sans-serif;
          }
        `,
        }}
      />
    </Head>
  );
}

// Component-level font loading
function TextWithFallback({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const [fontLoaded, setFontLoaded] = useState(false);

  useEffect(() => {
    // Check if font is loaded
    if ('fonts' in document) {
      document.fonts.load('16px Inter').then(() => {
        setFontLoaded(true);
      });
    }
  }, []);

  return (
    <span
      className={`${className} ${fontLoaded ? 'font-loaded' : 'font-loading'}`}
      style={{
        fontFamily: fontLoaded ? 'Inter, sans-serif' : 'Arial, sans-serif', // Fallback while loading
      }}
    >
      {children}
    </span>
  );
}
```

### Dynamic Content and Layout Shifts

```tsx
// Reserve space for dynamic content
function NewsletterSignup() {
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  return (
    <div
      className="newsletter-signup"
      style={{
        minHeight: 120, // Reserve space for all states
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {isSubmitted ? (
        <div className="success-message">
          <h3>Thanks for subscribing!</h3>
          <p>Check your email for confirmation.</p>
        </div>
      ) : (
        <form className="signup-form">
          <input type="email" placeholder="Enter your email" />
          <button disabled={isSubmitting}>{isSubmitting ? 'Subscribing...' : 'Subscribe'}</button>
        </form>
      )}
    </div>
  );
}

// Animate content changes without layout shift
function AnimatedContent({ show }: { show: boolean }) {
  return (
    <div style={{ overflow: 'hidden' }}>
      <div
        style={{
          transform: show ? 'translateY(0)' : 'translateY(-100%)',
          transition: 'transform 0.3s ease',
          opacity: show ? 1 : 0,
        }}
      >
        <p>This content animates in without causing layout shift</p>
      </div>
    </div>
  );
}
```

## Monitoring Core Web Vitals in Production

```tsx
// Comprehensive Web Vitals monitoring
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals';

class WebVitalsMonitor {
  private metrics: Map<string, number> = new Map();

  constructor() {
    this.setupObservers();
  }

  private setupObservers(): void {
    // Let web-vitals do the bookkeeping: buffered entries, CLS session windows,
    // grouping events into interactions for INP, and reporting when the page is hidden
    onLCP((metric) => this.handleMetric(metric));
    onINP((metric) => this.handleMetric(metric));
    onCLS((metric) => this.handleMetric(metric));
  }

  private handleMetric(metric: Metric): void {
    // INP and CLS can be reported more than once per page—the latest value wins
    this.metrics.set(metric.name, metric.value);
    this.reportMetric(metric.name, metric.value);
  }

  private reportMetric(name: string, value: number): void {
    // Send to analytics
    if (typeof gtag !== 'undefined') {
      gtag('event', 'web_vitals', {
        event_category: 'Performance',
        event_label: name,
        value: Math.round(name === 'CLS' ? value * 1000 : value),
      });
    }

    // Send to custom endpoint
    fetch('/api/web-vitals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        metric: name,
        value,
        url: location.href,
        timestamp: Date.now(),
      }),
      keepalive: true, // Let the request outlive the page—metrics often arrive as it's hidden
    }).catch(() => {
      // Fail silently to avoid affecting user experience
    });
  }

  getMetrics(): Record<string, number> {
    return Object.fromEntries(this.metrics);
  }
}

// Initialize monitoring
const webVitalsMonitor = new WebVitalsMonitor();
```

## Testing and Debugging

```tsx
// Development tools for Web Vitals debugging
function WebVitalsDevTools() {
  const [metrics, setMetrics] = useState<Record<string, number>>({});

  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      // Import web-vitals in development
      import('web-vitals').then(({ onLCP, onINP, onCLS }) => {
        // By default these only report once the value is final (often when the tab is
        // hidden). `reportAllChanges` keeps a debugging overlay up to date as you go.
        const options = { reportAllChanges: true };

        onLCP((metric) => {
          setMetrics((prev) => ({ ...prev, LCP: metric.value }));

          // Highlight LCP element
          const lcpElement = (metric.entries.at(-1) as any)?.element;
          if (lcpElement) {
            lcpElement.style.outline = '3px solid orange';
            lcpElement.setAttribute('data-lcp', 'true');
          }
        }, options);

        // INP only shows up after you've interacted with the page
        onINP((metric) => {
          setMetrics((prev) => ({ ...prev, INP: metric.value }));
        }, options);

        onCLS((metric) => {
          setMetrics((prev) => ({ ...prev, CLS: metric.value }));
        }, options);
      });
    }
  }, []);

  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 10,
        right: 10,
        background: '#000',
        color: '#fff',
        padding: 10,
        borderRadius: 5,
        fontSize: 12,
        zIndex: 9999,
      }}
    >
      <div>LCP: {metrics.LCP?.toFixed(0)}ms</div>
      <div>INP: {metrics.INP?.toFixed(0)}ms</div>
      <div>CLS: {metrics.CLS?.toFixed(3)}</div>
    </div>
  );
}
```

## Common Pitfalls and Solutions

### Pitfall: Optimizing for Lab Data Only

```tsx
// ❌ Bad: Treating one Lighthouse run as the whole story
// Lighthouse's default mobile run is already throttled (simulated Slow 4G, 4x CPU slowdown),
// but it's still a single cold load on a simulated device—not your real users

// ✅ Good: Also test conditions rougher than the default
import puppeteer, { PredefinedNetworkConditions } from 'puppeteer';

async function testRealWorldConditions() {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();

  // Slow 3G is a slower profile than Lighthouse's default Slow 4G
  await page.emulateNetworkConditions(PredefinedNetworkConditions['Slow 3G']);

  // Simulate low-end mobile CPU
  await page.emulateCPUThrottling(6); // 6x slower than normal

  await page.goto('http://localhost:3000');

  // Read LCP from the page (`buffered` returns entries from before the observer existed)
  const lcp = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          resolve(entries[entries.length - 1].startTime);
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      }),
  );
  console.log('LCP under throttling:', `${Math.round(lcp)}ms`);

  await browser.close();
}
```

## Next Steps

Core Web Vitals optimization is an ongoing process, not a one-time fix. Key takeaways:

1. **Measure in production** - Lab data doesn't always reflect real user experience
2. **Focus on the user journey** - Optimize the most important user flows first
3. **Test on real devices** - Your MacBook Pro isn't representative of your users
4. **Monitor regressions** - Set up alerts for when metrics degrade
5. **Balance optimization with development velocity** - Don't sacrifice maintainability for marginal gains

The investment in Core Web Vitals pays dividends in user engagement, conversion rates, and search rankings. Start with the biggest wins (image optimization, font loading, skeleton screens), then systematically address more complex performance challenges.
