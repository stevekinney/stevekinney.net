---
title: The cache() API
description: 'Dedupe expensive work within a server render with cache(), which turns pure functions into shared, per-request resources.'
---

React's `cache()` function takes pure functions and makes them memoized and deduplicated across your Server Component tree. Think of it as a supercharged version of `useMemo()` that works at the function level instead of the component level—and crucially, shares results between components when they call the same function with the same arguments.

`cache()` only works in React Server Components, and its memory lasts for a single server request. Within that window, it gives you a powerful tool for eliminating redundant API calls, database queries, and heavy computations that would otherwise run multiple times for the same data.

## What Problems Does cache() Solve?

Before diving into how `cache()` works, let's understand the problems it addresses. Consider this scenario: you have a blog post component that needs user information, and several child components that also need that same user data.

```ts
// ❌ Without cache() - multiple redundant calls
async function UserProfile({ userId }: { userId: string }) {
  const user = await fetchUser(userId); // First API call

  return (
    <div>
      <UserAvatar userId={userId} /> {/* Second API call inside */}
      <UserPosts userId={userId} />  {/* Third API call inside */}
      <h1>{user.name}</h1>
    </div>
  );
}

async function UserAvatar({ userId }: { userId: string }) {
  const user = await fetchUser(userId); // Duplicate call!
  return <img src={user.avatar} alt={user.name} />;
}
```

Without `cache()`, each component makes its own call to `fetchUser()`, even when they're asking for the same user. This creates unnecessary network requests, database hits, and performance bottlenecks.

## Basic Usage

The `cache()` function is simple to use—you wrap any pure function, and React handles deduplication automatically:

```ts
import { cache } from 'react';

// ✅ Cached version - only one call per unique userId per request
const fetchUser = cache(async (userId: string) => {
  console.log(`Fetching user ${userId}`); // This logs only once per userId
  const response = await fetch(`/api/users/${userId}`);
  return response.json();
});

async function UserProfile({ userId }: { userId: string }) {
  const user = await fetchUser(userId); // First call

  return (
    <div>
      <UserAvatar userId={userId} /> {/* Uses cached result */}
      <UserPosts userId={userId} />  {/* Uses cached result */}
      <h1>{user.name}</h1>
    </div>
  );
}

async function UserAvatar({ userId }: { userId: string }) {
  const user = await fetchUser(userId); // Returns cached result instantly
  return <img src={user.avatar} alt={user.name} />;
}
```

With `cache()`, React tracks function calls by their arguments and returns the same result for identical inputs. The "Fetching user" log appears only once per unique `userId`, regardless of how many components call the function.

## Cache Scope and Lifecycle

Understanding when and where `cache()` works is crucial for using it effectively. The cache has specific boundaries:

### Server-Side Scope

In React Server Components, the cache lasts for the duration of a single request:

```ts
const getPostWithComments = cache(async (postId: string) => {
  // This expensive join query runs only once per postId per request
  return db.query(`
    SELECT posts.*, comments.*
    FROM posts
    LEFT JOIN comments ON posts.id = comments.post_id
    WHERE posts.id = ?
  `, [postId]);
});

// Multiple components can use this without duplicate database hits
async function BlogPost({ postId }: { postId: string }) {
  const data = await getPostWithComments(postId);

  return (
    <article>
      <PostContent postId={postId} /> {/* Uses cache */}
      <CommentSection postId={postId} /> {/* Uses cache */}
    </article>
  );
}
```

### Client-Side Behavior

`cache()` is for Server Components only. Wrapping a function in `cache()` and calling it from a Client Component doesn't memoize anything—the function simply runs again on every call. For an expensive calculation in a Client Component, reach for `useMemo` instead:

```ts
function DataVisualization({ dataset }: { dataset: number[] }) {
  // This computation only reruns when dataset changes
  const result = useMemo(() => {
    return dataset.reduce((acc, val) => acc + Math.sqrt(val), 0);
  }, [dataset]);

  return (
    <div>
      <Chart data={result} />
      <Summary data={result} />
    </div>
  );
}
```

> [!NOTE]
> `useMemo` caches per component instance, so it won't share work _between_ components the way `cache()` does on the server. On the client, compute the value once in a common parent and pass it down.

## Advanced Patterns

### Caching with Complex Arguments

The `cache()` function compares each argument with `Object.is`, so object references matter:

```ts
const queryProducts = cache(async (filters: ProductFilters) => {
  return db.products.findMany({
    where: filters,
    include: { category: true, reviews: true },
  });
});

// ❌ Creates new object each render - cache miss
async function ProductList() {
  const products = await queryProducts({ category: 'electronics', inStock: true });
  // ...
}

// ✅ Stable object reference - cache hit
const ELECTRONICS_FILTER = { category: 'electronics', inStock: true };

async function ProductList() {
  const products = await queryProducts(ELECTRONICS_FILTER);
  // ...
}
```

For dynamic filters, pass primitives instead of an object. The cache lookup happens _before_ your function runs, so normalizing the object inside the function is too late to help:

```ts
// ✅ Primitive arguments are compared by value
const queryProducts = cache(async (category: string, inStock: boolean) => {
  return db.products.findMany({ where: { category, inStock } });
});

async function ProductList({ category }: { category: string }) {
  const products = await queryProducts(category, true);
  // ...
}
```

### Combining with Other React Features

Cache works beautifully with Suspense and error boundaries:

```ts
const fetchUserProfile = cache(async (userId: string) => {
  const response = await fetch(`/api/users/${userId}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch user ${userId}`);
  }
  return response.json();
});

function UserDashboard({ userId }: { userId: string }) {
  return (
    <ErrorBoundary fallback={<div>Failed to load user</div>}>
      <Suspense fallback={<div>Loading user...</div>}>
        <UserProfile userId={userId} />
        <UserSettings userId={userId} /> {/* Shares cached data */}
      </Suspense>
    </ErrorBoundary>
  );
}

async function UserProfile({ userId }: { userId: string }) {
  const user = await fetchUserProfile(userId);
  return <div>{user.name}</div>;
}

async function UserSettings({ userId }: { userId: string }) {
  const user = await fetchUserProfile(userId); // Same cache entry
  return <div>{user.email}</div>;
}
```

### Cache Lifetime and Invalidation

There's nothing to invalidate by hand: React throws away the cache for every memoized function at the start of each server request. Within a request, every component sees the same result; the next request starts fresh.

The one thing you do need to get right is _where_ you call `cache()`. Each call creates a new memoized function with its own, separate cache:

```ts
// ❌ A brand-new memoized function (and empty cache) on every render
async function UserProfile({ userId }: { userId: string }) {
  const getUser = cache(loadUserFromDatabase);
  const user = await getUser(userId);
  // ...
}

// ✅ Create it once at module scope and import it wherever it's needed
export const getUser = cache(loadUserFromDatabase);

async function UserProfile({ userId }: { userId: string }) {
  const user = await getUser(userId);
  // ...
}
```

If you need results to survive across requests—or to be invalidated on demand—that's a job for your framework's or data layer's cache, not `cache()`.

## Real-World Use Cases™

### Database Query Optimization

Perfect for deduplicating identical queries made by several server components during one request. (It won't batch queries for _different_ ids, so it isn't a fix for N+1 problems on its own.)

```ts
const getUserById = cache(async (id: string) => {
  return prisma.user.findUnique({
    where: { id },
    include: { profile: true, settings: true }
  });
});

const getPostsByUserId = cache(async (userId: string) => {
  return prisma.post.findMany({
    where: { authorId: userId },
    include: { comments: true }
  });
});

// Multiple components can use these without duplicate database hits
async function UserPage({ userId }: { userId: string }) {
  const user = await getUserById(userId);
  const posts = await getPostsByUserId(userId);

  return (
    <div>
      <UserHeader user={user} />
      <UserStats userId={userId} /> {/* Reuses getUserById cache */}
      <PostList posts={posts} />
    </div>
  );
}
```

### API Response Deduplication

Eliminate redundant external API calls across your component tree:

```ts
const fetchWeatherData = cache(async (city: string) => {
  const response = await fetch(
    `https://api.weather.com/current?city=${encodeURIComponent(city)}`
  );
  return response.json();
});

function WeatherDashboard({ city }: { city: string }) {
  return (
    <div>
      <CurrentWeather city={city} />     {/* First API call */}
      <WeatherForecast city={city} />    {/* Uses cache */}
      <WeatherAlerts city={city} />      {/* Uses cache */}
    </div>
  );
}
```

### Expensive Computations

Cache heavy calculations in Server Components that depend on stable inputs:

```ts
const calculateComplexMetrics = cache((rawData: DataPoint[]) => {
  console.log('Running expensive calculation...');

  return {
    mean: rawData.reduce((sum, point) => sum + point.value, 0) / rawData.length,
    standardDeviation: calculateStdDev(rawData),
    percentiles: calculatePercentiles(rawData),
    trendAnalysis: performTrendAnalysis(rawData)
  };
});

function AnalyticsDashboard({ data }: { data: DataPoint[] }) {
  return (
    <div>
      <MetricsSummary data={data} />
      <TrendChart data={data} />
    </div>
  );
}

function MetricsSummary({ data }: { data: DataPoint[] }) {
  const metrics = calculateComplexMetrics(data); // Runs the calculation
  return <Summary mean={metrics.mean} deviation={metrics.standardDeviation} />;
}

function TrendChart({ data }: { data: DataPoint[] }) {
  const metrics = calculateComplexMetrics(data); // Same array reference, so it's a cache hit
  return <LineChart points={metrics.trendAnalysis} />;
}
```

## Performance Considerations

While `cache()` is powerful, use it thoughtfully:

### Memory Usage

Cached results stay in memory until the cache scope ends. For server requests, this means until the request completes. Be mindful of large data structures:

```ts
// ❌ Potentially memory-heavy
const loadEntireDataset = cache(async () => {
  return db.hugeTable.findMany(); // Could be gigabytes
});

// ✅ More targeted caching
const loadUserSubset = cache(async (userId: string) => {
  return db.users.findUnique({
    where: { id: userId },
    include: { recentActivity: { take: 10 } },
  });
});
```

### Function Purity

Only cache pure functions—functions that return the same output for the same input and have no side effects:

```ts
// ❌ Not pure - has side effects
const countAndFetch = cache(async (id: string) => {
  await incrementCounter(); // Side effect: skipped whenever there's a cache hit
  return fetchUser(id);
});

// ✅ Pure function - perfect for caching
const fetchUser = cache(async (id: string) => {
  return db.user.findUnique({ where: { id } });
});
```

### Argument Complexity

Simple arguments work best. Complex objects require careful consideration:

```ts
// ✅ Simple, stable arguments
const fetchUser = cache(async (id: string) => {
  /* ... */
});

// ⚠️ Arrays and objects are compared by reference - ensure stability
const calculateSum = cache((numbers: number[]) => {
  // Only a cache hit when the very same array is passed again
});
const complexQuery = cache(async (filters: ComplexFilters) => {
  // Make sure filters object is stable across calls
});
```

## When NOT to Use cache()

Cache isn't always the right choice:

1. **Frequently changing data**: If inputs change on every call, caching provides no benefit
2. **Side-effectful functions**: Functions that modify external state shouldn't be cached
3. **Memory-constrained environments**: Large cached results can cause memory issues
4. **Client Components**: `cache()` only memoizes in Server Components—use `useMemo` on the client

## Next Steps

Now that you understand `cache()`, you can eliminate redundant work within each server render. Consider how this pairs with other React 19 features like Server Components and the `use()` hook for building efficient, performant applications.
