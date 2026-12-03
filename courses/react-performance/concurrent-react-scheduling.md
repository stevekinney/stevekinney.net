---
title: Concurrent React and Scheduling
description: >-
  Learn how React can pause and resume work to keep interactions smooth—design
  components that play nicely with the scheduler.
---

React 18 introduced concurrent features that fundamentally change how React processes updates. Instead of blocking the main thread until every component renders, React can now pause and resume work—keeping your app responsive even during expensive operations. This isn't just about making things faster; it's about making the _right things_ fast and ensuring user interactions never feel sluggish.

Understanding React's scheduler helps you write components that cooperate with the system rather than fight against it. You'll learn to distinguish between urgent and non-urgent work, leverage built-in prioritization, and design interfaces that feel smooth regardless of the complexity happening underneath.

## How React's Scheduler Works

Before concurrent features, React's rendering was like a single-lane highway—once React started rendering, it couldn't stop until the entire component tree was complete. If you had a heavy component that took 200ms to render, your entire UI would freeze for that duration.

React's concurrent scheduler introduces **time-slicing** and **priority-based scheduling**. Think of it as upgrading from a single-lane highway to a smart traffic system with multiple lanes, priority rules, and the ability to pause lower-priority traffic when emergency vehicles need to pass.

Here's the key insight: not all updates are created equal. A user clicking a button expects immediate feedback, while updating a data visualization can wait a few milliseconds. The scheduler uses this priority hierarchy:

```ts
// From React's internal priority levels (simplified)
enum Priority {
  ImmediatePriority = 1, // User input, focus events
  UserBlockingPriority = 2, // Click handlers, form inputs
  NormalPriority = 3, // Data fetching, network requests
  LowPriority = 4, // Analytics, logging
  IdlePriority = 5, // Background cleanup tasks
}
```

The scheduler can interrupt lower-priority work when higher-priority work arrives, ensuring your app stays responsive to user interactions.

## Understanding Transitions

The most practical way to leverage React's scheduler is through **transitions**. A transition marks a state update as non-urgent, allowing React to interrupt the render it causes for more important work.

```ts
import { memo, useTransition, useState } from 'react';

function SearchResults() {
  const [query, setQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isPending, startTransition] = useTransition();

  const handleSearch = (nextQuery: string) => {
    setQuery(nextQuery); // Urgent: update input immediately

    startTransition(() => {
      // Non-urgent: only a cheap state update goes in here
      setSearchQuery(nextQuery);
    });
  };

  return (
    <div>
      <input
        value={query}
        onChange={e => handleSearch(e.target.value)}
        placeholder="Search..."
      />
      {isPending && <div>Searching...</div>}
      <ResultsList query={searchQuery} />
    </div>
  );
}

// The expensive work happens while this component renders
const ResultsList = memo(function ResultsList({ query }: { query: string }) {
  const results = expensiveSearch(query);

  return (
    <ul>
      {results.map(result => (
        <ResultItem key={result.id} result={result} />
      ))}
    </ul>
  );
});
```

This pattern keeps the input responsive—users see their typing immediately. The urgent render skips `ResultsList` entirely (it's wrapped in `memo` and its `query` prop hasn't changed yet), and the expensive render happens in the background, where React can abandon it and start over if they keep typing. React can only step away _between_ components, though—a single long function call like `expensiveSearch` still has to run to completion once it starts, so spread heavy work across many small components (or chunk it, as we'll see below) when you can.

> [!WARNING]
> React calls the function you pass to `startTransition` immediately and synchronously. Only the state updates inside it are marked as non-urgent—any expensive work you do _in the callback itself_ still blocks the event handler. Put a cheap `set` call in the transition and do the heavy lifting during render.

## Deferred Values for Expensive Computations

Sometimes you don't control the state update (maybe it's coming from a parent component), but you still want to defer expensive work. `useDeferredValue` lets you create a "delayed" version of a value that lags behind during rapid updates.

```ts
import { useDeferredValue, useMemo } from 'react';

function ExpensiveChart({ data }: { data: number[] }) {
  const deferredData = useDeferredValue(data);

  const chartElements = useMemo(() => {
    // This expensive computation uses the deferred value
    return deferredData.map((value, index) => (
      <ChartBar key={index} value={value} />
    ));
  }, [deferredData]);

  return (
    <div>
      {/* Show a hint that data is updating */}
      {data !== deferredData && (
        <div className="opacity-50">Updating chart...</div>
      )}
      <div className="chart">{chartElements}</div>
    </div>
  );
}
```

When `data` changes rapidly, `deferredData` will lag behind, preventing expensive chart recalculations on every keystroke. React will batch the updates and process them when it has spare time.

## Avoiding Common Scheduling Pitfalls

### Don't Wrap Everything in Transitions

Transitions are for updates whose result can wait. Don't put the update that gives an interaction its immediate feedback—the pressed state of a toggle, the text in an input—inside one. Wrapping the _work_ a click or submit kicks off is fine: that's what React 19 Actions and `<form action>` do, and the `useOptimistic` example below does exactly that.

```ts
// ❌ Bad: the toggle's own feedback waits behind lower-priority work
function Toggle() {
  const [on, setOn] = useState(false);
  const [, startTransition] = useTransition();

  return (
    <button aria-pressed={on} onClick={() => startTransition(() => setOn(!on))}>
      {on ? 'On' : 'Off'}
    </button>
  );
}

// ✅ Good: the feedback itself is urgent
function Toggle() {
  const [on, setOn] = useState(false);

  return (
    <button aria-pressed={on} onClick={() => setOn(!on)}>
      {on ? 'On' : 'Off'}
    </button>
  );
}
```

### Be Mindful of Transition Boundaries

Transitions only affect the state updates scheduled inside the `startTransition` callback. The callback itself runs right away, so expensive work inside it isn't deferred:

```ts
// ❌ This won't work as expected
function SearchComponent() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [, startTransition] = useTransition();

  const handleSearch = (newQuery: string) => {
    setQuery(newQuery);

    startTransition(() => {
      const filtered = expensiveFilter(newQuery); // Runs synchronously, blocking the keystroke
      setResults(filtered); // Only this update is non-urgent
    });
  };
}
```

It's tempting to "fix" this by moving `setQuery` into the transition too, but `query` drives a controlled input and transition updates can't be used to control text inputs. Keep the input's state urgent, put a cheap update in the transition, and let a memoized child do the filtering while it renders:

```ts
// ✅ The input updates urgently; the expensive render is non-urgent
// Replace the results state with: const [searchQuery, setSearchQuery] = useState('');
// then render <ResultsList query={searchQuery} /> (the memoized component from earlier)
const handleSearch = (newQuery: string) => {
  setQuery(newQuery); // Urgent: drives the <input>

  startTransition(() => {
    setSearchQuery(newQuery); // Non-urgent: drives the memoized results list
  });
};
```

## Real-World Scheduling Patterns

### Progressive Enhancement Pattern

Show immediate feedback for urgent updates while deferring expensive secondary work:

```ts
function UserProfile({ userId }: { userId: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [recommendations, setRecommendations] = useState<User[]>([]);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let ignore = false;

    // Urgent: Load user data immediately
    fetchUser(userId).then((data) => {
      if (!ignore) setUser(data);
    });

    // Non-urgent: Recommendations can wait
    fetchRecommendations(userId).then((data) => {
      if (ignore) return;

      // Wrap the update itself—it happens after the async work finishes
      startTransition(() => {
        setRecommendations(data);
      });
    });

    return () => {
      ignore = true;
    };
  }, [userId]);

  return (
    <div>
      {user ? (
        <UserCard user={user} />
      ) : (
        <UserCardSkeleton />
      )}

      {recommendations.length > 0 && (
        <RecommendationsList users={recommendations} />
      )}
    </div>
  );
}
```

### Optimistic Updates with Fallback

Combine transitions with `useOptimistic` for smooth interactions:

```ts
import { useOptimistic, useTransition } from 'react';

function TodoItem({
  todo,
  toggleAction,
}: {
  todo: Todo;
  toggleAction: (id: string) => Promise<void>;
}) {
  const [optimisticCompleted, setOptimisticCompleted] = useOptimistic(todo.completed);
  const [isPending, startTransition] = useTransition();

  const handleToggle = () => {
    startTransition(async () => {
      setOptimisticCompleted(!optimisticCompleted); // Immediate visual feedback
      await toggleAction(todo.id); // The real update happens in the background
    });
  };

  return (
    <div
      className={`todo-item ${isPending ? 'updating' : ''}`}
      onClick={handleToggle}
    >
      <Checkbox checked={optimisticCompleted} />
      <span>{todo.text}</span>
    </div>
  );
}
```

The optimistic value only lasts as long as the transition is pending. Once `toggleAction` settles, the checkbox goes back to showing `todo.completed`—the new value if the toggle went through, the original if it didn't. (If `toggleAction` throws, the error goes to the nearest error boundary.)

## Working with External Libraries

Not all libraries are concurrent-ready. Some perform synchronous operations that can't be interrupted:

```ts
// ❌ Problematic: Heavy synchronous work
function DataGrid({ data }: { data: any[] }) {
  const deferredData = useDeferredValue(data);

  // This heavy calculation still blocks the main thread
  const processedData = heavySyncProcessing(deferredData);

  return <Grid data={processedData} />;
}

// ✅ Better: Break work into chunks
function DataGrid({ data }: { data: any[] }) {
  const deferredData = useDeferredValue(data);
  const [processedData, setProcessedData] = useState([]);

  useEffect(() => {
    let cancelled = false;

    // Process data in chunks with yielding
    processDataInChunks(deferredData, setProcessedData, () => cancelled);

    // Stop the old run when the data changes
    return () => {
      cancelled = true;
    };
  }, [deferredData]);

  return <Grid data={processedData} />;
}

async function processDataInChunks(
  data: any[],
  setResult: (data: any[]) => void,
  isCancelled: () => boolean,
) {
  const chunks = chunkArray(data, 100);
  const results = [];

  for (const chunk of chunks) {
    const processed = processChunk(chunk);
    results.push(...processed);

    // Yield control back to the browser
    await new Promise(resolve => setTimeout(resolve, 0));
    if (isCancelled()) return;

    setResult([...results]);
  }
}
```

## Performance Monitoring and Debugging

React DevTools Profiler helps you understand how your transitions behave. To collect the same timings in code, wrap the slow part of the tree in a `<Profiler>`:

```ts
import { Profiler } from 'react';

function onRender(id: string, phase: string, actualDuration: number) {
  // Log timing data to your analytics
  analytics.track('render-performance', { id, phase, actualDuration });
}

function SearchPage({ searchQuery }: { searchQuery: string }) {
  return (
    // The id identifies this part of the tree in your measurements
    <Profiler id="search-results" onRender={onRender}>
      <ResultsList query={searchQuery} />
    </Profiler>
  );
}
```

`actualDuration` is the time spent rendering the profiled subtree for that update—exactly the number you want to watch shrink as you move work out of urgent renders.

> [!NOTE]
> Profiling adds overhead, so it's disabled in production builds by default. You'll need React's profiling build if you want these measurements from real users.

## When Not to Use Concurrent Features

Concurrent features aren't always the answer. Avoid them when:

- **Critical business logic**: Don't defer validation or security checks
- **Simple, fast updates**: The overhead isn't worth it for trivial operations
- **External timing requirements**: Some operations need precise timing control

```ts
// ❌ Don't defer critical validation feedback
function PaymentForm() {
  const [errors, setErrors] = useState<string[]>([]);
  const [, startTransition] = useTransition();

  const handleSubmit = (data: PaymentData) => {
    startTransition(() => {
      setErrors(validatePayment(data)); // This should be immediate!
    });
  };
}

// ✅ Keep validation feedback urgent
function PaymentForm() {
  const [errors, setErrors] = useState<string[]>([]);

  const handleSubmit = async (data: PaymentData) => {
    const validationErrors = validatePayment(data);
    setErrors(validationErrors); // Urgent
    if (validationErrors.length > 0) return;

    await submitPayment(data); // Also urgent

    // Not state updates—there's nothing here for a transition to defer
    trackPaymentSuccess(data);
    clearFormCache();
  };
}
```

Transitions only change the priority of React state updates. Wrapping analytics calls or cleanup in `startTransition` doesn't move them to the background—they run immediately, right where you call them.

## Next Steps

React's concurrent features give you fine-grained control over when work happens, but they're tools that require thoughtful application. Start by identifying the expensive operations in your app—data processing, complex renders, or heavy computations—and experiment with moving the state updates that trigger them into transitions.

The goal isn't to make everything concurrent, but to ensure user interactions always feel responsive while non-critical work happens in the background. Your users will notice the difference, even if they can't quite put their finger on why your app feels more polished than the competition.
