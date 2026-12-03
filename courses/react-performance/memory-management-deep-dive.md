---
title: Memory Management Deep Dive
description: >-
  Master React memory management, leak detection, and garbage collection
  optimization for production applications
---

You've built a beautiful React app. Users love it. Then the support tickets start rolling in: "The app gets slower over time." "My browser tab crashed." "It's using 2GB of RAM!" Sound familiar? Welcome to the world of JavaScript memory management, where even the best developers accidentally create memory leaks that slowly strangle their applications.

Here's the thing: React's declarative model makes it easy to forget about memory. Components mount, unmount, re-render... but what about all those event listeners, timers, subscriptions, and closures you created along the way? They're still there, holding references, preventing garbage collection, and slowly consuming your users' RAM.

Let's dive deep into how memory works in JavaScript and React, how to identify and fix leaks, and how to build applications that run for days without degrading.

## Understanding JavaScript Memory Management

Before we fix memory issues, we need to understand how JavaScript manages memory.

```typescript
interface MemoryLifecycle {
  allocation: 'automatic';
  usage: 'tracked by references';
  deallocation: 'garbage collection';
}

// Memory allocation happens automatically
const user = { name: 'Alice' }; // Allocates memory for object
const numbers = [1, 2, 3]; // Allocates memory for array
const handler = () => {}; // Allocates memory for function

// Memory is freed when no longer referenced
let data = { large: 'dataset' };
data = null; // Original object can now be garbage collected
```

### The Garbage Collector

JavaScript uses mark-and-sweep garbage collection:

```typescript
interface GarbageCollectionProcess {
  markPhase: 'identify reachable objects from roots';
  sweepPhase: 'free memory of unreachable objects';
  roots: ['global object', 'currently executing stack', 'DOM references'];
}

// Objects reachable from roots stay in memory
const globalRef = { keepMe: true }; // Root reference

function createLeak() {
  const localData = { temporary: true };

  // ❌ Creates a leak - global reference to local data
  window.leaked = localData;

  // ✅ No leak - local data can be collected
  const isolated = { temporary: true };
  return null;
}
```

## Memory Leak Sources in React Architecture

React's component lifecycle and hooks create specific patterns where memory leaks commonly occur. For practical detection and debugging workflows, see [Memory Leak Detection](./memory-leak-detection.md).

### React-Specific Memory Considerations

```typescript
// React's reference management challenges
interface ReactMemoryConsiderations {
  componentLifecycle: 'mount → update → unmount';
  closureCapture: 'hooks capture variables from render scope';
  referenceStability: 'new objects created on every render';
  effectCleanup: 'manual cleanup required for side effects';
}

// What memoization does (and doesn't do) for memory
const MemoizedPanel = memo(Panel);

const MemoryPatterns: React.FC = () => {
  // The inline arrow function is still allocated on every render—useCallback
  // just hands back the cached one and lets the new one be collected
  const handleClick = useCallback(() => {
    // ...
  }, []);

  // Same story: the cached object (plus its dependency array) is extra
  // retained memory, not less
  const panelStyle = useMemo(() => ({
    color: 'red',
    margin: 10
  }), []);

  // What you get in exchange is a stable identity, and that only matters to
  // something that compares it—a memo() component or a dependency array
  return <MemoizedPanel style={panelStyle} onClick={handleClick} />;
};
```

In other words, `useCallback` and `useMemo` are tools for referential stability, not for saving memory. A short-lived object created during render is cheap for the garbage collector to clean up.

### Closure Memory Patterns

Understanding how closures interact with React's render cycles:

```typescript
// Closures hold references, not copies
const ClosureMemoryExample: React.FC<{ data: LargeDataset }> = ({ data }) => {
  // This closure references `data`—but React already holds `data` as this
  // component's props for as long as it's mounted. The callback adds nothing
  // meaningful, and it's replaced when `data` changes.
  const processData = useCallback(() => {
    return data.items.map(item => transformItem(item));
  }, [data]);

  // Depending on just `items` doesn't save memory either. What it buys you is
  // a callback whose identity survives changes to the rest of `data`.
  const { items } = data;
  const processItems = useCallback(() => {
    return items.map(item => transformItem(item));
  }, [items]);

  // The "latest ref" pattern gives you a callback whose identity never changes.
  // The ref still points at the whole `data` object, so no memory is saved—and
  // the ref is only updated after the commit, so call this from event handlers
  // and effects, not during render.
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; }, [data]);

  const processWithRef = useCallback(() => {
    return dataRef.current.items.map(item => transformItem(item));
  }, []);

  return <ProcessedList processor={processWithRef} />;
};
```

A closure becomes a memory problem when something that outlives the component—a global listener, a timer, a module-level cache—keeps it alive. That's a cleanup problem, not a closure-size problem.

## Advanced Memory Optimization Patterns

### WeakMap for Component Metadata

Use WeakMap for metadata that should be garbage collected with components:

```typescript
// Component metadata that doesn't prevent GC
const componentMetadata = new WeakMap<object, Metadata>();

const TrackedComponent: React.FC<Props> = (props) => {
  const componentRef = useRef({});

  useEffect(() => {
    // Metadata will be GC'd when component unmounts
    componentMetadata.set(componentRef.current, {
      mountTime: Date.now(),
      renderCount: 0,
    });

    // No need to manually clean WeakMap on unmount
    // Entry will be GC'd automatically
  }, []);

  return <div>{/* Component content */}</div>;
};
```

### Object Pooling for Frequent Allocations

Reuse objects instead of creating new ones:

```typescript
class ObjectPool<T> {
  private pool: T[] = [];
  private factory: () => T;
  private reset: (obj: T) => void;

  constructor(factory: () => T, reset: (obj: T) => void) {
    this.factory = factory;
    this.reset = reset;
  }

  acquire(): T {
    return this.pool.pop() || this.factory();
  }

  release(obj: T): void {
    this.reset(obj);
    this.pool.push(obj);
  }
}

// Use in React component
const ParticleSystem: React.FC = () => {
  const particlePool = useMemo(() =>
    new ObjectPool<Particle>(
      () => ({ x: 0, y: 0, vx: 0, vy: 0, active: false }),
      (p) => { p.active = false; }
    ), []
  );

  const spawnParticle = useCallback(() => {
    const particle = particlePool.acquire();
    particle.x = Math.random() * 100;
    particle.y = Math.random() * 100;
    particle.active = true;
    return particle;
  }, [particlePool]);

  // Return particles to pool when done
  const destroyParticle = useCallback((particle: Particle) => {
    particlePool.release(particle);
  }, [particlePool]);

  return <Canvas onSpawn={spawnParticle} onDestroy={destroyParticle} />;
};
```

### Memory-Efficient State Management

Keep one source of truth in state and derive the rest. This isn't about bytes—two state variables that point at the same object share it—it's about not keeping stale objects around:

```typescript
// ❌ Storing the selected object alongside the list
const RedundantState: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  // When `users` is refetched or edited, `selectedUser` still points at the
  // old object: stale data on screen, and an old object that can't be collected
  return <UserList users={users} selected={selectedUser} />;
};

// ✅ Store the ID and derive the object
const DerivedState: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedUser = users.find(user => user.id === selectedId) ?? null;

  return <UserList users={users} selected={selectedUser} />;
};
```

## Memory Profiling and Detection

### Using Chrome DevTools Memory Profiler

```typescript
// Mark important operations for profiling
const ProfiledOperation: React.FC = () => {
  const performOperation = useCallback(() => {
    // Mark in timeline
    performance.mark('operation-start');

    // Do expensive operation
    const result = expensiveOperation();

    performance.mark('operation-end');

    // Use the returned entry—looking it up by name would keep finding the first run
    const measure = performance.measure('operation', 'operation-start', 'operation-end');
    console.log(`Operation took ${measure.duration}ms`);

    // Entries pile up in the performance timeline unless you clear them
    performance.clearMarks('operation-start');
    performance.clearMarks('operation-end');
    performance.clearMeasures('operation');

    return result;
  }, []);

  return <button onClick={performOperation}>Run Operation</button>;
};
```

### Automated Memory Leak Detection

Build memory monitoring into your app:

> [!WARNING] `performance.memory` only exists in Chromium
> The examples below use `performance.memory`, which is deprecated, non-standard, and only available in Chromium-based browsers. Treat it as a development aid or a rough signal from the Chromium slice of your users—not something to build cross-browser logic on. Its intended replacement, `performance.measureUserAgentSpecificMemory()`, is still experimental and requires a cross-origin isolated page.

```typescript
class MemoryMonitor {
  private baseline: number = 0;
  private threshold: number;
  private checkInterval: number;
  private intervalId?: NodeJS.Timeout;

  constructor(thresholdMB: number = 50, checkIntervalMs: number = 30000) {
    this.threshold = thresholdMB * 1024 * 1024;
    this.checkInterval = checkIntervalMs;
  }

  start() {
    if (!performance.memory) {
      console.warn('Memory API not available');
      return;
    }

    this.baseline = performance.memory.usedJSHeapSize;

    this.intervalId = setInterval(() => {
      const current = performance.memory.usedJSHeapSize;
      const increase = current - this.baseline;

      if (increase > this.threshold) {
        console.error(`Memory leak detected! Increase: ${(increase / 1024 / 1024).toFixed(2)}MB`);
        this.reportLeak(increase);
      }
    }, this.checkInterval);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }

  private reportLeak(bytes: number) {
    // Send to monitoring service
    fetch('/api/metrics/memory-leak', {
      method: 'POST',
      body: JSON.stringify({
        increase: bytes,
        current: performance.memory.usedJSHeapSize,
        limit: performance.memory.jsHeapSizeLimit,
        timestamp: Date.now()
      })
    });
  }
}

// Use in your app
const App: React.FC = () => {
  useEffect(() => {
    const monitor = new MemoryMonitor();
    monitor.start();

    return () => monitor.stop();
  }, []);

  return <Router />;
};
```

### Memory Snapshots for Testing

Integrate memory testing into your test suite:

```typescript
// memory.test.ts
import { test, expect } from '@playwright/test';

// Only meaningful in Chromium launched with GC exposed: without `performance.memory`
// both readings are 0, and without `window.gc` you're measuring uncollected garbage.
test('should not leak memory on navigation', async ({ page }) => {
  await page.goto('/');

  // Take initial snapshot
  const initialMemory = await page.evaluate(() => {
    if (performance.memory) {
      return performance.memory.usedJSHeapSize;
    }
    return 0;
  });

  // Navigate through app
  for (let i = 0; i < 10; i++) {
    await page.click('[data-testid="next-page"]');
    await page.waitForLoadState('networkidle');
    await page.goBack();
  }

  // Force garbage collection (if available in test environment)
  await page.evaluate(() => {
    if (window.gc) window.gc();
  });

  // Check final memory
  const finalMemory = await page.evaluate(() => {
    if (performance.memory) {
      return performance.memory.usedJSHeapSize;
    }
    return 0;
  });

  // Allow for some growth but flag significant leaks
  const growth = finalMemory - initialMemory;
  const growthMB = growth / 1024 / 1024;

  expect(growthMB).toBeLessThan(10); // Less than 10MB growth
});
```

## Production Memory Management

### Implementing Memory Pressure Handling

In Chromium, you can approximate memory pressure from how full the JS heap is:

```typescript
// A rough heuristic: this compares the JS heap to its own size limit. It says
// nothing about how much memory the device actually has left.
const useMemoryPressure = () => {
  const [pressure, setPressure] = useState<'low' | 'moderate' | 'critical'>('low');

  useEffect(() => {
    if (!('memory' in performance)) return;

    const checkPressure = () => {
      const used = performance.memory.usedJSHeapSize;
      const limit = performance.memory.jsHeapSizeLimit;
      const usage = used / limit;

      if (usage > 0.9) {
        setPressure('critical');
      } else if (usage > 0.7) {
        setPressure('moderate');
      } else {
        setPressure('low');
      }
    };

    const interval = setInterval(checkPressure, 5000);
    return () => clearInterval(interval);
  }, []);

  return pressure;
};

const AdaptiveComponent: React.FC = () => {
  const pressure = useMemoryPressure();

  // Adapt behavior based on memory pressure
  const renderQuality = useMemo(() => {
    switch (pressure) {
      case 'critical':
        return 'low'; // Minimal features
      case 'moderate':
        return 'medium'; // Reduced features
      default:
        return 'high'; // Full features
    }
  }, [pressure]);

  return (
    <div>
      {renderQuality === 'high' && <RichVisualizations />}
      {renderQuality === 'medium' && <BasicVisualizations />}
      {renderQuality === 'low' && <TextOnly />}
    </div>
  );
};
```

### Memory-Aware Caching

Implement caches that respond to memory pressure:

```typescript
class MemoryAwareCache<K, V> {
  private cache = new Map<K, { value: V; size: number; lastAccess: number }>();
  private totalSize = 0;
  private maxSize: number;

  constructor(maxSizeMB: number = 50) {
    this.maxSize = maxSizeMB * 1024 * 1024;
  }

  set(key: K, value: V, sizeBytes: number) {
    // Remove old entry if exists
    if (this.cache.has(key)) {
      const old = this.cache.get(key)!;
      this.totalSize -= old.size;
    }

    // Evict if necessary
    while (this.totalSize + sizeBytes > this.maxSize && this.cache.size > 0) {
      this.evictLRU();
    }

    this.cache.set(key, {
      value,
      size: sizeBytes,
      lastAccess: Date.now(),
    });
    this.totalSize += sizeBytes;
  }

  get(key: K): V | undefined {
    const entry = this.cache.get(key);
    if (entry) {
      entry.lastAccess = Date.now();
      return entry.value;
    }
    return undefined;
  }

  private evictLRU() {
    let oldestKey: K | undefined;
    let oldestTime = Infinity;

    for (const [key, entry] of this.cache) {
      if (entry.lastAccess < oldestTime) {
        oldestTime = entry.lastAccess;
        oldestKey = key;
      }
    }

    if (oldestKey !== undefined) {
      const entry = this.cache.get(oldestKey)!;
      this.totalSize -= entry.size;
      this.cache.delete(oldestKey);
    }
  }

  clear() {
    this.cache.clear();
    this.totalSize = 0;
  }
}
```

## Best Practices Checklist

✅ **Always clean up in useEffect:**

- Remove event listeners
- Clear timers and intervals
- Close connections
- Cancel subscriptions

✅ **Don't let closures outlive their component:**

- Unregister callbacks from listeners, timers, and caches
- Extract static functions
- Memoize for stable references, not to save memory

✅ **Monitor memory in production:**

- Track heap size metrics
- Set up leak detection
- Alert on memory pressure

✅ **Optimize state management:**

- Normalize data structures
- Store IDs and derive objects instead of keeping stale copies
- Implement virtual scrolling for large lists

✅ **Profile regularly:**

- Take heap snapshots during development
- Run memory leak tests
- Monitor long-running sessions

## Summary

Memory management in React requires understanding both JavaScript's garbage collection and React's specific patterns:

1. **Reference Management** - Control what objects stay in memory through careful reference handling
2. **Closure Lifetimes** - Make sure nothing long-lived keeps a component's closures alive
3. **Lifecycle Awareness** - Use React's cleanup patterns consistently
4. **Production Monitoring** - Track memory usage and detect leaks in real applications

Master these fundamentals, and memory leaks become preventable rather than mysterious. The garbage collector handles the details—your job is managing what stays reachable.
