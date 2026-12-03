---
title: The use() Hook
description: >-
  Simplify async and context consumption by letting components 'use' resources
  directly, with Suspense driving the UI flow.
---

React 19's `use()` hook fundamentally changes how you handle asynchronous data and context in your components. Instead of managing loading states, error boundaries, and promise resolution yourself, `use()` lets you "unwrap" promises and context values directly in your component body—while Suspense handles the coordination. It's like having `await` for React components, but with better composition and cleaner error handling.

The `use()` hook works with two types of resources: **promises** (for async data) and **context** (for shared state). When you pass a promise to `use()`, React will suspend the component until the promise resolves, then render with the resolved value. When you pass context, it's effectively a more flexible version of `useContext` that can be called conditionally.

Let's explore how `use()` simplifies data fetching, improves performance, and creates more maintainable component architectures.

## Why use() Matters

Before `use()`, handling async data meant juggling loading states, error boundaries, and promise resolution across multiple hooks. You'd typically see something like this:

```tsx
// ❌ The old way: lots of ceremony
function UserProfile({ userId }: { userId: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    fetchUser(userId)
      .then(setUser)
      .catch(setError)
      .finally(() => setLoading(false));
  }, [userId]);

  if (loading) return <div>Loading...</div>;
  if (error) throw error;
  if (!user) return null;

  return <div>{user.name}</div>;
}
```

With `use()` and Suspense, this becomes dramatically simpler:

```tsx
// ✅ The new way: direct resource consumption
function UserProfile({ userPromise }: { userPromise: Promise<User> }) {
  const user = use(userPromise);
  return <div>{user.name}</div>;
}
```

The loading states and error handling are now handled by Suspense boundaries higher up in your component tree, leading to better separation of concerns and more declarative code. Notice that the component _receives_ a promise rather than creating one—where that promise comes from matters a lot, and we'll get to it shortly.

## Basic Promise Usage

The most common use case for `use()` is consuming promises. Here's how it works in practice:

```tsx
import { use, Suspense } from 'react';

// Your existing async functions work as-is
async function fetchUserData(id: string): Promise<User> {
  const response = await fetch(`/api/users/${id}`);
  if (!response.ok) throw new Error('Failed to fetch user');
  return response.json();
}

// Cache the promise so every render reads the same instance
const userCache = new Map<string, Promise<User>>();

function getUser(id: string): Promise<User> {
  if (!userCache.has(id)) {
    userCache.set(id, fetchUserData(id));
  }
  return userCache.get(id)!;
}

function UserCard({ userId }: { userId: string }) {
  // use() unwraps the promise and gives you the resolved value
  const user = use(getUser(userId));

  return (
    <div className="user-card">
      <h2>{user.name}</h2>
      <p>{user.email}</p>
    </div>
  );
}

// Wrap with Suspense to handle the loading state
function App() {
  return (
    <Suspense fallback={<div>Loading user…</div>}>
      <UserCard userId="123" />
    </Suspense>
  );
}
```

When `UserCard` renders, `use(getUser(userId))` will:

1. Suspend the component on the first render while the promise is pending
2. Show the Suspense fallback until the promise resolves
3. Re-render with the resolved data once available
4. Throw to the nearest error boundary if the promise rejects

> [!NOTE]
> `use()` can only be called during render—not in event handlers, effects, or other non-render contexts. This is because it needs to integrate with React's rendering cycle to coordinate suspension.

## Working with Context

The `use()` hook also works with React context, providing a more flexible alternative to `useContext`:

```tsx
import { use, createContext } from 'react';

const ThemeContext = createContext<'light' | 'dark'>('light');

function ThemedButton() {
  // This is equivalent to useContext(ThemeContext)
  const theme = use(ThemeContext);

  return <button className={`btn-${theme}`}>Themed Button</button>;
}
```

The key difference is that `use()` can be called conditionally, whereas `useContext` must always be called at the top level:

```tsx
function ConditionalTheme({ showThemed }: { showThemed: boolean }) {
  // ✅ This works with use()
  const theme = showThemed ? use(ThemeContext) : 'default';

  // ❌ This wouldn't work with useContext
  // const theme = showThemed ? useContext(ThemeContext) : 'default';

  return <div className={`theme-${theme}`}>Content</div>;
}
```

This flexibility is particularly useful for components that might not always need context values, or when building reusable components that work with optional context providers.

## Caching and Performance

One crucial aspect of `use()` is understanding how React handles promise caching. React doesn't automatically cache promises—if you pass a new promise instance on each render, you'll get into an infinite suspend/re-render loop:

```tsx
// ❌ Creates a new promise on every render - infinite loop!
function BadExample({ userId }: { userId: string }) {
  const user = use(fetch(`/api/users/${userId}`).then((r) => r.json()));
  return <div>{user.name}</div>;
}
```

Instead, you need to ensure promise stability. Here are several approaches:

### Passing the Promise as a Prop

Create the promise _before_ rendering the component that reads it—in a Server Component, a route loader, or an event handler—and pass it down:

```tsx
// page.tsx (Server Component): start the request, but don't await it
export default function Page({ userId }: { userId: string }) {
  const userPromise = fetchUser(userId);

  return (
    <Suspense fallback={<div>Loading user…</div>}>
      <UserProfile userPromise={userPromise} />
    </Suspense>
  );
}

// user-profile.tsx (Client Component, marked with 'use client')
export function UserProfile({ userPromise }: { userPromise: Promise<User> }) {
  const user = use(userPromise);
  return <div>{user.name}</div>;
}
```

> [!WARNING]
> `useMemo` is not a promise cache. When a component suspends before it has mounted, React throws away everything from that render attempt—memoized values included—and starts over. `useMemo(() => fetchUser(userId), [userId])` creates a brand-new promise on every retry, which puts you right back in the loop.

### External Promise Management

```tsx
// Create promises outside of components or in a cache
const userPromiseCache = new Map<string, Promise<User>>();

function getCachedUserPromise(userId: string) {
  if (!userPromiseCache.has(userId)) {
    userPromiseCache.set(userId, fetchUser(userId));
  }
  return userPromiseCache.get(userId)!;
}

function UserProfile({ userId }: { userId: string }) {
  const user = use(getCachedUserPromise(userId));
  return <div>{user.name}</div>;
}
```

### Using with Data Fetching Libraries

Libraries like SWR, React Query, or Relay already handle promise caching for you:

```tsx
import useSWR from 'swr';

function UserProfile({ userId }: { userId: string }) {
  const { data } = useSWR(`/api/users/${userId}`, fetcher, {
    suspense: true, // Enable Suspense mode
  });

  // No need for use() here - SWR handles it
  return <div>{data.name}</div>;
}
```

## Error Handling

Error handling with `use()` follows React's standard error boundary pattern. When a promise rejects, the error is thrown during render and caught by the nearest error boundary. React doesn't export an `ErrorBoundary` component—you write one as a class component or use a package like `react-error-boundary`:

```tsx
import { use, Suspense } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

function UserProfile({ userId }: { userId: string }) {
  const user = use(getCachedUserPromise(userId)); // Throws if promise rejects
  return <div>{user.name}</div>;
}

function App() {
  return (
    <ErrorBoundary fallback={<div>Something went wrong!</div>}>
      <Suspense fallback={<div>Loading...</div>}>
        <UserProfile userId="123" />
      </Suspense>
    </ErrorBoundary>
  );
}
```

For more granular error handling, you can catch errors in your data fetching functions:

```tsx
async function fetchUserSafely(userId: string): Promise<User | null> {
  try {
    return await fetchUser(userId);
  } catch (error) {
    console.error('Failed to fetch user:', error);
    return null; // Return fallback instead of throwing
  }
}

// userPromise was created with fetchUserSafely() outside of render and passed in
function UserProfile({ userPromise }: { userPromise: Promise<User | null> }) {
  const user = use(userPromise);

  if (!user) {
    return <div>User not found</div>;
  }

  return <div>{user.name}</div>;
}
```

## Real-World Patterns

### Composing Multiple Async Resources

One of `use()`'s strengths is composing multiple async resources cleanly:

```tsx
function UserDashboard({ userId }: { userId: string }) {
  // Kick off (or look up) all three requests before reading any of them.
  // Each helper returns a cached promise, like getCachedUserPromise above.
  const userPromise = getCachedUserPromise(userId);
  const postsPromise = getCachedPostsPromise(userId);
  const statsPromise = getCachedStatsPromise(userId);

  const user = use(userPromise);
  const posts = use(postsPromise);
  const stats = use(statsPromise);

  return (
    <div>
      <UserHeader user={user} />
      <UserStats stats={stats} />
      <PostsList posts={posts} />
    </div>
  );
}

// Wrap in Suspense to handle loading states collectively
function App() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <UserDashboard userId="123" />
    </Suspense>
  );
}
```

### Waterfall vs Parallel Loading

Be mindful of how you structure your async calls. `use()` suspends the component right where it's called, so nothing below that line runs until the promise resolves. If a later request only _starts_ below that line, you've built a waterfall:

```tsx
// ❌ Waterfall: second request waits for first
function UserWithPosts({ userId }: { userId: string }) {
  const user = use(getCachedUserPromise(userId));
  const posts = use(getCachedPostsPromise(user.id)); // Not even requested until user resolves

  return <UserPostsList user={user} posts={posts} />;
}

// ✅ Parallel: both requests start before the first use()
function UserWithPosts({ userId }: { userId: string }) {
  const userPromise = getCachedUserPromise(userId);
  const postsPromise = getCachedPostsPromise(userId);

  const user = use(userPromise);
  const posts = use(postsPromise);

  return <UserPostsList user={user} posts={posts} />;
}
```

### Progressive Enhancement

`use()` works great for progressive enhancement where you want to show partial data immediately:

```tsx
function ArticlePage({ articleId }: { articleId: string }) {
  return (
    <div>
      <Suspense fallback={<ArticleSkeleton />}>
        <ArticleContent articleId={articleId} />
      </Suspense>

      <Suspense fallback={<CommentsSkeleton />}>
        <ArticleComments articleId={articleId} />
      </Suspense>

      <Suspense fallback={<RelatedSkeleton />}>
        <RelatedArticles articleId={articleId} />
      </Suspense>
    </div>
  );
}
```

Each section can load independently, providing a better user experience than waiting for everything to load at once.

## Migration Strategies

### From `useEffect` + `useState`

If you're migrating from traditional `useEffect` + `useState` patterns:

```tsx
// Before: manual state management
function UserProfile({ userId }: { userId: string }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchUser(userId).then((user) => {
      setUser(user);
      setLoading(false);
    });
  }, [userId]);

  if (loading) return <div>Loading...</div>;
  return <div>{user?.name}</div>;
}

// After: use() + Suspense, reading from a promise cache
function UserProfile({ userId }: { userId: string }) {
  const user = use(getCachedUserPromise(userId));
  return <div>{user.name}</div>;
}
```

### From Data Fetching Libraries

Many data fetching libraries already support Suspense, making migration straightforward:

```tsx
// With TanStack Query (React Query)
import { useSuspenseQuery } from '@tanstack/react-query';

function UserProfile({ userId }: { userId: string }) {
  const { data: user } = useSuspenseQuery({
    queryKey: ['user', userId],
    queryFn: () => fetchUser(userId),
  });

  return <div>{user.name}</div>;
}
```

## Performance Considerations

### When to Use use() vs Traditional Hooks

`use()` shines when you want:

- **Declarative async code**: No manual loading states
- **Better composition**: Multiple async resources in one component
- **Simplified error handling**: Let error boundaries handle failures
- **Server-side rendering**: Works better with RSC and SSR

Stick with traditional hooks when you need:

- **Imperative control**: Manual loading states or conditional fetching
- **Legacy compatibility**: Working with older React versions
- **Fine-grained loading UX**: Different loading states for different parts of your UI

### Bundle Size and Conditional Reads

`use()` is part of React's core bundle, so there's no additional weight. And because it can be called conditionally, a component only has to wait for the resources it actually needs:

```tsx
// ✅ Good: only read the analytics promise when it was requested
function UserProfile({ userPromise, analyticsPromise }: Props) {
  const user = use(userPromise);

  // The parent only creates analyticsPromise when analytics are enabled
  const analytics = analyticsPromise ? use(analyticsPromise) : null;

  return (
    <div>
      <UserCard user={user} />
      {analytics && <AnalyticsPanel data={analytics} />}
    </div>
  );
}
```

## Looking Forward

The `use()` hook represents React's vision for simpler, more declarative async programming. Combined with React Server Components and the `cache` API, it enables patterns like:

- **Automatic deduplication**: The same promise used across components resolves once
- **Streaming SSR**: Server-rendered content can stream in progressively
- **Better DevX**: Less boilerplate, clearer intent, easier debugging

As the ecosystem evolves, expect to see more libraries and frameworks embrace `use()` for cleaner async patterns. The key is understanding when and how to apply it effectively—which often means rethinking your data flow from imperative state management to declarative resource consumption.

## Prerequisites

- Understanding of React Suspense and error boundaries
- Experience with promises and async/await in JavaScript
- Basic knowledge of React context
- Familiarity with data fetching patterns

## Practical Examples

Real-world scenarios where use() excels:

- **Dashboard applications** - Multiple data sources loading in parallel
- **Content management systems** - Progressive content loading
- **E-commerce sites** - Product details with related items
- **Social media feeds** - Posts, comments, and user data composition

Start small by migrating a few simple async components to `use()`, get comfortable with the Suspense boundary patterns, and gradually apply it to more complex data fetching scenarios. Your future self (and your teammates) will thank you for the cleaner, more maintainable code.
