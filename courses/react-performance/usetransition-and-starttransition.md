---
title: useTransition and startTransition
description: >-
  Mark non-urgent updates so urgent ones stay snappy—keep typing smooth while
  expensive UI catches up in the background.
---

React 18 introduced concurrent features that help keep your app responsive even when doing expensive work. At the heart of this is the concept of **transitions**—marking some updates as less urgent so the more important ones (like responding to user input) don't get blocked. Think of it like traffic management: express lanes for urgent updates, regular lanes for everything else.

`useTransition` and `startTransition` let you defer non-urgent state updates, preventing the renders they cause from blocking the UI thread while users are actively typing, clicking, or scrolling. Instead of freezing up during a heavy render, your app stays interactive while the expensive rendering happens in the background.

## The Problem: Blocking Updates

Before we dive into the solution, let's understand what we're solving. Consider this search component that filters a large list:

```tsx
// ❌ This blocks the UI during expensive filtering
function SearchResults() {
  const [query, setQuery] = useState('');
  const [items] = useState(generateLargeDataset); // 10,000+ items

  // This filtering happens synchronously and blocks typing
  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search..." />
      {filteredItems.map((item) => (
        <div key={item.id}>{item.name}</div>
      ))}
    </div>
  );
}
```

When you type in the search box, each keystroke triggers expensive filtering that blocks the UI. The input feels sluggish because React can't update the input value until the filtering completes. Not exactly the smooth experience your users expect.

## Enter `useTransition`

`useTransition` gives you a way to mark updates as "transitions"—non-urgent updates that can be interrupted by more important work:

```tsx
import { memo, useTransition, useState } from 'react';

// ✅ Smooth typing with transitions
function SearchResults() {
  const [query, setQuery] = useState('');
  const [filteredQuery, setFilteredQuery] = useState('');
  const [items] = useState(generateLargeDataset);
  const [isPending, startTransition] = useTransition();

  const handleSearch = (value: string) => {
    setQuery(value); // Urgent: update input immediately

    startTransition(() => {
      setFilteredQuery(value); // Non-urgent: defer filtering
    });
  };

  return (
    <div>
      <input value={query} onChange={(e) => handleSearch(e.target.value)} placeholder="Search..." />
      {isPending && <div>Filtering...</div>}
      <FilteredList items={items} query={filteredQuery} />
    </div>
  );
}

// The expensive filtering and rendering lives in a memoized child
const FilteredList = memo(function FilteredList({
  items,
  query,
}: {
  items: Item[];
  query: string;
}) {
  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div>
      {filteredItems.map((item) => (
        <div key={item.id}>{item.name}</div>
      ))}
    </div>
  );
});
```

Here's what's happening:

- **Immediate update**: `setQuery(value)` is a regular, urgent update, so typing stays responsive
- **Deferred update**: `setFilteredQuery(value)` inside `startTransition` gets lower priority
- **Skipped work**: `FilteredList` is wrapped in `memo`, so the urgent render skips it—its props don't change until the transition renders
- **Loading state**: `isPending` tells us when the transition is still processing

The input updates immediately while the expensive filtering happens in the background. If the user keeps typing, React will interrupt the ongoing filtering to handle the new input.

## `useTransition` Hook Deep Dive

The `useTransition` hook returns a tuple with two elements:

```tsx
const [isPending, startTransition] = useTransition();
```

### isPending

A boolean indicating whether any transition is currently pending. Use this to show loading indicators:

```tsx
function FilteredList() {
  const [isPending, startTransition] = useTransition();

  return (
    <div>
      {isPending && <div className="loading-spinner">Updating results...</div>}
      {/* Your filtered content */}
    </div>
  );
}
```

### startTransition

A function that wraps state updates you want to mark as transitions:

```tsx
const handleExpensiveUpdate = (newData) => {
  // Urgent updates outside the transition
  setLoadingState(true);

  startTransition(() => {
    // Non-urgent updates inside the transition
    setSourceData(newData);
    setCurrentPage(1);
    setSelectedItems([]);
  });
};
```

Multiple state updates inside `startTransition` are batched together as a single, interruptible transition.

> [!WARNING]
> React calls the function you pass to `startTransition` immediately. It marks the state updates scheduled during that call as transitions—it doesn't run your code later or in the background. Keep the callback to cheap `set` calls and do the expensive processing while rendering (in a memoized child or a `useMemo`), where it can actually be deprioritized.

## startTransition (Standalone)

You don't always need the `isPending` state. For cases where you just want to mark updates as non-urgent, import `startTransition` directly:

```tsx
import { memo, startTransition } from 'react';

function TabContainer() {
  const [activeTab, setActiveTab] = useState('home');
  const [contentTab, setContentTab] = useState('home');

  const switchTab = (tab: string) => {
    setActiveTab(tab); // Urgent: update tab highlight immediately

    startTransition(() => {
      // Non-urgent: render the expensive tab content
      setContentTab(tab);
    });
  };

  return (
    <div>
      <div className="tabs">
        {tabs.map((tab) => (
          <button
            key={tab}
            className={tab === activeTab ? 'active' : ''}
            onClick={() => switchTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      <div className="tab-content">
        <TabContent tab={contentTab} />
      </div>
    </div>
  );
}

// memo lets the urgent render (the tab highlight) skip the expensive content
const TabContent = memo(function TabContent({ tab }: { tab: string }) {
  return <>{getContentForTab(tab)}</>;
});
```

The tab highlighting happens immediately (great UX), while the potentially expensive content rendering happens as a transition.

## Real-World Patterns

### Search with Debouncing

Combine transitions with debouncing for even better search performance:

```tsx
function AdvancedSearch() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isPending, startTransition] = useTransition();

  // Debounce the search to avoid excessive API calls
  const debouncedSearch = useCallback(
    debounce((searchQuery: string) => {
      startTransition(async () => {
        const nextResults = await performSearch(searchQuery);

        // Updates after an await need their own startTransition
        startTransition(() => {
          setResults(nextResults);
        });
      });
    }, 300),
    [],
  );

  useEffect(() => {
    if (query) {
      debouncedSearch(query);
    } else {
      setResults([]);
    }
  }, [query, debouncedSearch]);

  return (
    <div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search products..."
      />

      {isPending && <div>Searching...</div>}

      <div className="results">
        {results.map((result) => (
          <SearchResult key={result.id} item={result} />
        ))}
      </div>
    </div>
  );
}
```

### Data Visualization Updates

Perfect for charts and graphs that need expensive recalculations:

```tsx
import { memo, useMemo, useState, useTransition } from 'react';

function DataDashboard() {
  const [filters, setFilters] = useState(defaultFilters);
  const [appliedFilters, setAppliedFilters] = useState(defaultFilters);
  const [isPending, startTransition] = useTransition();

  const updateFilters = (newFilters: Filters) => {
    setFilters(newFilters); // Update UI immediately

    startTransition(() => {
      setAppliedFilters(newFilters); // Non-urgent: drives the chart
    });
  };

  // Expensive data processing runs in the transition's render, not the event handler
  const chartData = useMemo(
    () => processLargeDataset(rawData, appliedFilters),
    [rawData, appliedFilters],
  );

  return (
    <div>
      <FilterControls filters={filters} onChange={updateFilters} />

      {isPending && <div className="chart-loading">Updating visualization...</div>}

      {/* Chart is wrapped in memo, so it only re-renders when chartData changes */}
      <Chart data={chartData} />
    </div>
  );
}

const Chart = memo(function Chart({ data }: { data: ChartPoint[] }) {
  /* expensive rendering */
});
```

## When NOT to Use Transitions

Transitions aren't always the answer. Avoid them for:

### Critical User Feedback

Don't defer updates that provide immediate feedback for user actions:

```tsx
// ❌ Don't defer form validation feedback
const handleSubmit = () => {
  startTransition(() => {
    setErrors(validateForm(formData)); // User needs immediate feedback
  });
};

// ✅ Show validation errors immediately
const handleSubmit = () => {
  setErrors(validateForm(formData));
};
```

### Small, Fast Updates

For trivial state changes, transitions add unnecessary complexity:

```tsx
// ❌ Overkill for simple updates
const [count, setCount] = useState(0);

const increment = () => {
  startTransition(() => {
    setCount((c) => c + 1); // This is already fast
  });
};

// ✅ Keep it simple
const increment = () => {
  setCount((c) => c + 1);
};
```

## Performance Considerations

### Measuring Impact

Use React DevTools Profiler to measure the actual impact:

```tsx
// Before adding transitions, profile this component
function ExpensiveList({ items, query }) {
  const filteredItems = useMemo(() => {
    // Expensive filtering logic
    return items.filter((item) => complexFilterLogic(item, query));
  }, [items, query]);

  return (
    <div>
      {filteredItems.map((item) => (
        <ExpensiveListItem key={item.id} item={item} />
      ))}
    </div>
  );
}
```

> [!TIP]
> Only add transitions if you can measure a real improvement in user experience. Don't optimize prematurely.

## Migration Strategy

Converting existing components to use transitions:

### Step 1: Identify Expensive Operations

Look for operations that cause noticeable UI freezing:

- Large list filtering/sorting
- Complex calculations
- Heavy DOM updates
- Data processing

### Step 2: Split State

Separate immediate updates from expensive ones:

```tsx
// Before: Single state causes blocking updates
const [searchState, setSearchState] = useState({
  query: '',
  results: [],
});

// After: Split for different update priorities
const [query, setQuery] = useState('');
const [results, setResults] = useState([]);
```

### Step 3: Add Transitions Incrementally

Start with the most problematic components:

```tsx
// Start here: Most obvious wins
function ProductSearch() {
  const [isPending, startTransition] = useTransition();
  // ... transition logic
}

// Then move to: Secondary bottlenecks
function DataTable() {
  // ... apply same pattern
}
```

### Step 4: Measure and Iterate

Use performance profiling to validate improvements and find the next optimization target.

## Common Gotchas

### Updates After `await` Aren't Part of the Transition

React only marks the state updates scheduled _synchronously_ while your callback runs. Anything that happens after an `await` (or inside a `setTimeout`) is a regular, urgent update:

```tsx
// ❌ setResults runs after the await, so it isn't a transition
const handleUpdate = () => {
  startTransition(async () => {
    const data = await fetchResults(query);
    setResults(data);
  });
};

// ✅ Wrap updates after an await in another startTransition
const handleUpdate = () => {
  startTransition(async () => {
    const data = await fetchResults(query);

    startTransition(() => {
      setResults(data);
    });
  });
};
```

### Transitions Don't Make Code Faster

Transitions don't magically speed up your code—they just keep a slow _render_ from blocking urgent updates. And they do nothing at all for slow code inside the callback, which runs synchronously:

```tsx
// ❌ Still slow—and it blocks the event handler, too
startTransition(() => {
  setResults(reallySlowOperation(data)); // This runs right now!
});

// ✅ Defer the state change, then make the render it triggers cheaper
startTransition(() => {
  // Pair with memoization, virtualization, web workers, etc.
  setAppliedData(data);
});
```

## Next Steps

Now that you understand transitions, you're ready to build more responsive React applications. The key is identifying which updates are urgent (typing, pressing, hovering) versus which can wait (search results, data visualization, rendering the next screen).
