---
title: Understanding Reconciliation in React 19
description: >-
  Demystify how React compares trees, chooses updates, and schedules work—then
  apply the rules to ship snappy, predictable UIs.
---

React's reconciliation process is the magic behind how your components update efficiently—but it's also where most performance problems hide. If you've ever wondered why your React app feels sluggish, or why changing one component causes unexpected re-renders elsewhere, you're in the right place. Let's demystify how React compares component trees, decides what needs updating, and schedules that work in React 19.

By the end of this, you'll understand the reconciliation algorithm well enough to write components that work _with_ React instead of fighting against it (and debug performance issues like the seasoned engineer you're becoming).

## What is Reconciliation?

Reconciliation is React's process for figuring out what changed between renders and updating the DOM accordingly. Think of it like a very smart diff algorithm—React compares the new component tree (what you want to render) against the previous tree (what's currently on screen) and calculates the minimal set of changes needed.

Here's the key insight: **React never directly manipulates the DOM during render**. Instead, it builds a virtual representation of what the UI should look like, compares it to the previous version, and then applies only the necessary changes. This process happens in two phases:

1. **Render Phase**: React calls your components and builds the new virtual tree
2. **Commit Phase**: React applies the calculated changes to the actual DOM

The reconciliation algorithm is what makes React fast—instead of re-creating the entire DOM on every state change, it surgically updates only what needs to change.

## The Reconciliation Algorithm

React's reconciliation follows a set of predictable rules. Understanding these rules is crucial because they determine when your components re-render and how efficiently your app performs.

### Rule 1: Different Element Types = Complete Replacement

When React encounters elements of different types in the same position, it tears down the entire subtree and builds a new one from scratch.

```tsx
// ❌ This will destroy and recreate the entire subtree
function Application({ isLoggedIn }: { isLoggedIn: boolean }) {
  if (isLoggedIn) {
    return <div>Welcome back!</div>;
  }
  return <span>Please log in</span>; // Different element type!
}

// ✅ Better: Same element type, different content
function Application({ isLoggedIn }: { isLoggedIn: boolean }) {
  return <div>{isLoggedIn ? 'Welcome back!' : 'Please log in'}</div>;
}
```

In the first example, switching between `div` and `span` causes React to:

1. Unmount the old `div` and call cleanup effects
2. Create a new `span` from scratch
3. Run all initialization effects

This is expensive and loses component state. The second approach keeps the same `div` and only updates its text content.

### Rule 2: Elements with Keys are Compared by Key

Keys help React identify which items have changed, been added, or removed. Without keys, React uses position-based matching, which can cause performance issues and bugs.

```tsx
// ❌ Without keys, React matches by position
function TodoList({ todos }: { todos: Todo[] }) {
  return (
    <ul>
      {todos.map((todo) => (
        <li>{todo.text}</li> // No key!
      ))}
    </ul>
  );
}

// ✅ With keys, React matches by identity
function TodoList({ todos }: { todos: Todo[] }) {
  return (
    <ul>
      {todos.map((todo) => (
        <li key={todo.id}>{todo.text}</li>
      ))}
    </ul>
  );
}
```

Here's what happens when you add an item to the beginning of the list:

**Without keys**: React matches by position, so it thinks you changed the content of every existing item and added one at the end. It rewrites the text of every `<li>` in the DOM, and any state or focus tied to an item stays with the _position_ instead of following the item.

**With keys**: React recognizes the existing items by their keys, leaves their DOM nodes alone, and inserts one new node at the front. Much more efficient!

Either way, the `map` callback runs again for every item—keys don't stop that. What keys change is how much DOM work the commit has to do, and whether state stays attached to the right item.

> [!WARNING]
> Don't use array indices as keys if your list can reorder, or if items can be inserted or removed. The index keys stay exactly where they are while the data moves underneath them, so React thinks each position still holds the same item. Component state, input values, and focus end up stuck to the wrong item.

### Rule 3: Same Component Type = Reconcile Props and State

When React encounters the same component type in the same position, it keeps the component instance alive and updates only the changed props.

```tsx
function UserProfile({ userId, theme }: { userId: string; theme: 'light' | 'dark' }) {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    fetchUser(userId).then(setUser);
  }, [userId]);

  return <div className={theme}>{user ? <h1>{user.name}</h1> : <div>Loading...</div>}</div>;
}

// When parent re-renders with same userId but different theme:
// - Component instance stays the same
// - State (user) is preserved
// - Only the className updates
// - useEffect doesn't re-run because userId didn't change
```

This is why React components can maintain state across re-renders—as long as they stay in the same position with the same type, React preserves the component instance.

## Batching and Concurrent Rendering

Two features shape how often reconciliation runs and whether it can be interrupted. Both arrived in React 18—React 19 didn't introduce them, but it builds on them and you get both by default.

### Automatic Batching Everywhere

Since React 18, automatic batching works consistently across all contexts—including `setTimeout`, promises, and native event handlers. Before that, only updates inside React event handlers were batched.

```tsx
// ✅ These are automatically batched
function handleClick() {
  setCount(count + 1);
  setName('Alice');
  setActive(true);
  // Only one re-render happens, not three!
}

// ✅ Even in async contexts
setTimeout(() => {
  setCount(count + 1);
  setName('Bob');
  // Still batched—this was two renders before React 18
}, 1000);
```

This means fewer unnecessary re-renders and better performance out of the box.

### Concurrent Rendering

The concurrent renderer (also from React 18) can pause a low-priority render to handle a high-priority update—like user input—and then pick the work back up. This isn't automatic for every update, though. You opt in by marking an update as non-urgent with `useTransition` or `useDeferredValue`.

```tsx
function Search({ items }: { items: Item[] }) {
  const [query, setQuery] = useState('');
  // Lags behind `query` when React is busy
  const deferredQuery = useDeferredValue(query);

  return (
    <>
      {/* Urgent: the input updates immediately */}
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      {/* Non-urgent: this render can be interrupted by the next keystroke */}
      <SearchResults items={items} query={deferredQuery} />
    </>
  );
}

const SearchResults = React.memo(function SearchResults({
  items,
  query,
}: {
  items: Item[];
  query: string;
}) {
  const results = items.filter((item) => item.name.includes(query));

  return (
    <div>
      {results.map((result) => (
        <ResultItem key={result.id} result={result} />
      ))}
    </div>
  );
});
```

Typing stays responsive because React renders the input with the new `query` first, then re-renders `SearchResults` with the deferred value in the background. If another keystroke lands mid-render, React throws that work away and starts over. (`React.memo` matters here: it lets the urgent render skip `SearchResults` entirely, since `deferredQuery` hasn't changed yet.)

## Common Reconciliation Performance Pitfalls

Understanding reconciliation helps you avoid these common performance traps.

One thing to hold onto for the first two: by default, a component re-renders whenever its parent does, regardless of whether its props changed. Prop identity only starts to matter when something is _comparing_ props—a child wrapped in `React.memo`, or a prop used in a `useEffect`, `useMemo`, or `useCallback` dependency array.

### Pitfall 1: Creating Objects in Render

```tsx
const UserAvatar = React.memo(function UserAvatar({ user, style }: UserAvatarProps) {
  return <img src={user.avatarUrl} alt={user.name} style={style} />;
});

// ❌ Creates a new object every render, defeating the memo
function UserCard({ user }: { user: User }) {
  return (
    <UserAvatar
      user={user}
      style={{ borderRadius: '50%', width: 40 }} // New object!
    />
  );
}

// ✅ Stable reference
const AVATAR_STYLE = { borderRadius: '50%', width: 40 };

function UserCard({ user }: { user: User }) {
  return <UserAvatar user={user} style={AVATAR_STYLE} />;
}
```

`UserAvatar` is memoized, so it should skip rendering when its props are the same. The first version creates a new `style` object on every render, so the shallow comparison fails every time and the memo never pays off. Hoisting the object gives it a stable reference.

If `UserAvatar` _weren't_ memoized, none of this would matter—it would re-render with `UserCard` either way, and the inline object would be perfectly fine.

### Pitfall 2: Functions as Props

Same story as objects: a new function is a new reference, and that only costs you something when the child is memoized.

```tsx
const TodoItem = React.memo(function TodoItem({
  todo,
  onToggle,
}: {
  todo: Todo;
  onToggle: (todoId: string) => void;
}) {
  return (
    <li>
      <input type="checkbox" checked={todo.completed} onChange={() => onToggle(todo.id)} />
      {todo.text}
    </li>
  );
});

// ❌ New function for every item on every render, defeating the memo
function TodoList({ initialTodos }: { initialTodos: Todo[] }) {
  const [todos, setTodos] = useState(initialTodos);

  const toggleTodo = (todoId: string) => {
    setTodos((current) =>
      current.map((todo) => (todo.id === todoId ? { ...todo, completed: !todo.completed } : todo)),
    );
  };

  return (
    <ul>
      {todos.map((todo) => (
        <TodoItem
          key={todo.id}
          todo={todo}
          onToggle={() => toggleTodo(todo.id)} // New function!
        />
      ))}
    </ul>
  );
}

// ✅ One stable callback, passed straight through
function TodoList({ initialTodos }: { initialTodos: Todo[] }) {
  const [todos, setTodos] = useState(initialTodos);

  // The updater form means this closes over nothing that changes,
  // so the empty dependency array is correct.
  const toggleTodo = useCallback((todoId: string) => {
    setTodos((current) =>
      current.map((todo) => (todo.id === todoId ? { ...todo, completed: !todo.completed } : todo)),
    );
  }, []);

  return (
    <ul>
      {todos.map((todo) => (
        <TodoItem key={todo.id} todo={todo} onToggle={toggleTodo} />
      ))}
    </ul>
  );
}
```

Two details make the second version work, and you need both:

1. **`TodoItem` is wrapped in `React.memo`.** Without that, it re-renders whenever `TodoList` does and a stable `onToggle` buys you nothing.
2. **`toggleTodo` is passed directly**, and `TodoItem` supplies its own `todo.id`. If you write `onToggle={() => toggleTodo(todo.id)}`, you're back to creating a new function per item per render—the `useCallback` is still there, but nothing downstream ever sees its stable reference.

Now when one todo changes, only that `TodoItem` re-renders: the toggled todo gets a new object, every other todo keeps the same reference, and `toggleTodo` never changes. For more on when this is (and isn't) worth it, see [`useMemo` and `useCallback` in React 19](usememo-usecallback-in-react-19.md).

> [!TIP]
> The React Compiler can do this memoization for you automatically. It's a separate, opt-in build tool rather than part of React 19 itself, so you only get it if you've added it to your build.

### Pitfall 3: Conditional Rendering Position Changes

```tsx
// ❌ MainContent sits in a different place in each branch
function Dashboard({ showSidebar }: { showSidebar: boolean }) {
  if (showSidebar) {
    return (
      <div className="with-sidebar">
        <Sidebar />
        <main>
          <MainContent />
        </main>
      </div>
    );
  }

  return <MainContent />;
}

// ✅ MainContent keeps its position; only the sidebar comes and goes
function Dashboard({ showSidebar }: { showSidebar: boolean }) {
  return (
    <div className={showSidebar ? 'with-sidebar' : undefined}>
      {showSidebar && <Sidebar />}
      <main>
        <MainContent />
      </main>
    </div>
  );
}
```

In the first example, `MainContent` is the root in one branch and nested inside `div > main` in the other. Per Rule 1, React sees a different element type at the root, tears down the whole subtree, and mounts a brand-new `MainContent`—its state, its DOM, and its effects all start over every time the sidebar toggles.

The second version keeps `MainContent` at the same position, so it survives the toggle. Note that `{showSidebar && <Sidebar />}` is fine here: when the condition is `false`, the `false` still occupies that child slot, so the siblings after it don't shift.

## Optimizing for Reconciliation

Here are some practical strategies for writing reconciliation-friendly components:

### Use `React.memo()` Strategically

```tsx
// ✅ Memo prevents re-renders when props haven't changed
const ExpensiveComponent = React.memo(function ExpensiveComponent({
  data,
  onUpdate,
}: {
  data: ComplexData;
  onUpdate: (id: string) => void;
}) {
  // Expensive rendering logic here
  return <div>{/* Complex UI */}</div>;
});
```

`React.memo()` does a shallow comparison of props and skips re-rendering if nothing changed. It's particularly useful for components that receive stable props but have expensive rendering logic.

### Lift State Down

```tsx
// ❌ High-level state causes unnecessary re-renders
function App() {
  const [count, setCount] = useState(0);
  const [user, setUser] = useState(null);

  return (
    <div>
      <Header user={user} /> {/* Re-renders when count changes */}
      <Counter count={count} onIncrement={() => setCount((c) => c + 1)} />
      <Footer />
    </div>
  );
}

// ✅ State lives closer to where it's needed
function App() {
  const [user, setUser] = useState(null);

  return (
    <div>
      <Header user={user} /> {/* Stable now */}
      <CounterSection /> {/* Count state lives here */}
      <Footer />
    </div>
  );
}

function CounterSection() {
  const [count, setCount] = useState(0);
  return <Counter count={count} onIncrement={() => setCount((c) => c + 1)} />;
}
```

Moving state closer to where it's used reduces the number of components that need to re-render when that state changes.

### Separate Frequently-Changing State

```tsx
// ❌ Mouse position causes everything to re-render
function App() {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [user, setUser] = useState(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      setMousePos({ x: e.clientX, y: e.clientY });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <div>
      <UserProfile user={user} /> {/* Re-renders constantly! */}
      <MouseTracker position={mousePos} />
    </div>
  );
}

// ✅ Isolate frequently-changing state
function App() {
  const [user, setUser] = useState(null);

  return (
    <div>
      <UserProfile user={user} /> {/* Stable */}
      <MouseTrackerWrapper /> {/* Mouse state isolated here */}
    </div>
  );
}
```

Isolating rapidly-changing state prevents it from triggering unnecessary re-renders in unrelated components.

## Debugging Reconciliation Issues

React DevTools provides excellent insights into reconciliation performance:

### Profiler Tab

1. Open React DevTools
2. Go to the "Profiler" tab
3. Click "Record" and interact with your app
4. Stop recording to see which components re-rendered and why

Look for:

- **Unexpected re-renders**: Components that shouldn't have updated
- **Expensive renders**: Components taking a long time to render
- **Cascading updates**: One change triggering many others

### Why Did You Render

The [`@welldone-software/why-did-you-render`](https://www.npmjs.com/package/@welldone-software/why-did-you-render) library can automatically detect unnecessary re-renders:

```tsx
// In development only
if (process.env.NODE_ENV === 'development') {
  const whyDidYouRender = require('@welldone-software/why-did-you-render');
  whyDidYouRender(React);
}

// Mark components to track
MyComponent.whyDidYouRender = true;
```

This will log to the console whenever `MyComponent` re-renders with the same props, helping you identify reconciliation inefficiencies.

## Real-World Performance Patterns

Here are some patterns I've found effective in production React applications:

### Virtual Scrolling for Large Lists

```tsx
// ✅ Only render visible items
import { List, type RowComponentProps } from 'react-window';

// Defined at module scope so the row component type is stable across renders
function Row({ index, style, ariaAttributes, items }: RowComponentProps<{ items: Item[] }>) {
  return (
    <div style={style} {...ariaAttributes}>
      <ItemComponent item={items[index]} />
    </div>
  );
}

function VirtualizedList({ items }: { items: Item[] }) {
  return (
    <List
      style={{ height: 600 }}
      rowComponent={Row}
      rowCount={items.length}
      rowHeight={50}
      rowProps={{ items }}
    />
  );
}
```

Virtual scrolling only renders the items currently visible, keeping reconciliation work constant regardless of list size.

### Compound Components for Complex UIs

```tsx
// ✅ Stable structure, flexible content
function DataTable({ children }: { children: React.ReactNode }) {
  return <table>{children}</table>;
}

DataTable.Header = function TableHeader({ children }: { children: React.ReactNode }) {
  return <thead>{children}</thead>;
};

DataTable.Body = function TableBody({ children }: { children: React.ReactNode }) {
  return <tbody>{children}</tbody>;
};

// Usage maintains consistent tree structure
function UserTable({ users }: { users: User[] }) {
  return (
    <DataTable>
      <DataTable.Header>
        <tr>
          <th>Name</th>
          <th>Email</th>
        </tr>
      </DataTable.Header>
      <DataTable.Body>
        {users.map((user) => (
          <tr key={user.id}>
            <td>{user.name}</td>
            <td>{user.email}</td>
          </tr>
        ))}
      </DataTable.Body>
    </DataTable>
  );
}
```

Compound components provide consistent tree structure while keeping the API flexible and reconciliation-friendly.
