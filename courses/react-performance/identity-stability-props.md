---
title: Identity Stability Props
description: 'Track identity stability only where it matters: memoized props, dependency arrays, and context values that drive extra re-renders or repeated effects.'
---

React's performance model is built on comparing values to decide when components need to re-render. When you pass objects, arrays, or functions as props, their **identity**—not just their contents—determines whether React considers them "the same." Get this wrong, and you'll trigger unnecessary re-renders that can cascade through your component tree. Get it right, and your app stays snappy even as it grows.

The tricky part isn't understanding the concept (reference equality vs. deep equality), it's knowing when it actually matters and how to fix it without over-engineering your codebase with `useMemo` and `useCallback` everywhere.

## When Identity Actually Matters

Not every unstable reference causes performance problems. React is pretty fast at re-rendering components that haven't actually changed. But identity stability becomes critical in a few specific scenarios:

### Memoized Components with Object Props

When you've wrapped a component in `React.memo()`, it does a shallow comparison of props. If you pass a new object reference every render—even with identical contents—the memoization fails.

```tsx
// ❌ This will re-render every time, despite React.memo
const ExpensiveList = React.memo(
  ({ items, config }: { items: string[]; config: { sortBy: string; filterBy: string } }) => {
    console.log('Rendering expensive list...');
    return (
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  },
);

function App() {
  const [count, setCount] = useState(0);
  const items = ['apple', 'banana', 'cherry'];

  return (
    <div>
      <button onClick={() => setCount((c) => c + 1)}>Count: {count}</button>
      {/* New config object created every render! */}
      <ExpensiveList items={items} config={{ sortBy: 'name', filterBy: 'all' }} />
    </div>
  );
}
```

### `useEffect` Dependencies

Unstable references in dependency arrays cause effects to run on every render, even when the actual data hasn't changed:

```tsx
// ❌ Effect runs on every render
function UserProfile({ userId }: { userId: string }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    fetchUserData(userId, {
      fields: ['name', 'email', 'avatar'],
      cache: true,
    }).then(setUser);
  }, [userId, { fields: ['name', 'email', 'avatar'], cache: true }]);
  //           ^^^^ New object every render!

  return <div>{user?.name}</div>;
}
```

### Context Values

Perhaps the most insidious case—when context values change identity, every consumer re-renders:

```tsx
// ❌ All consumers re-render when App re-renders
function App() {
  const [theme, setTheme] = useState('light');
  const [user, setUser] = useState(null);

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        user,
        updateUser: (data) => setUser((prev) => ({ ...prev, ...data })),
      }}
    >
      <Dashboard />
    </AppContext.Provider>
  );
}
```

## The Anatomy of Unstable References

Let's look at the most common ways developers accidentally create new references:

### Inline Object Literals

Every time you write `{}` in JSX, you're creating a new object:

```tsx
// ❌ New object every render
<Component config={{ theme: 'dark', timeout: 5000 }} />;

// ✅ Stable reference
const config = { theme: 'dark', timeout: 5000 };
<Component config={config} />;

// ✅ Or memoize if it depends on props/state
const config = useMemo(
  () => ({
    theme: currentTheme,
    timeout: 5000,
  }),
  [currentTheme],
);
```

### Array Methods That Return New Arrays

Operations like `.filter()`, `.map()`, and `.slice()` always return new arrays, even if the contents are identical:

```tsx
// A stable array only helps because this child is memoized
const ExpensiveCompletedList = React.memo(function ExpensiveCompletedList({
  todos,
}: {
  todos: Todo[];
}) {
  return <ul>{/* ...expensive rendering */}</ul>;
});

function TodoList({ todos }: { todos: Todo[] }) {
  // ❌ Creates new array every render, even if no todos are completed
  const completedTodos = todos.filter((todo) => todo.completed);

  // ✅ Memoize when the operation might be expensive or affects children
  const completedTodos = useMemo(() => todos.filter((todo) => todo.completed), [todos]);

  return <ExpensiveCompletedList todos={completedTodos} />;
}
```

### Function Definitions

Functions defined inside components are recreated every render:

```tsx
// Function identity only matters here because SortableTable is memoized
const SortableTable = React.memo(function SortableTable({
  onSort,
}: {
  onSort: (field: string) => void;
}) {
  return <table>{/* ...expensive table rendering */}</table>;
});

// ❌ New function every render, so SortableTable's memo never gets to skip
function SearchResults({ query }: { query: string }) {
  const handleSort = (field: string) => {
    // sorting logic
  };

  return <SortableTable onSort={handleSort} />;
}

// ✅ Stable callback, so SortableTable can skip re-rendering
function SearchResults({ query }: { query: string }) {
  const handleSort = useCallback((field: string) => {
    // sorting logic
  }, []); // No dependencies = same function every time

  return <SortableTable onSort={handleSort} />;
}
```

## Strategies for Stable Identity

The key is applying the right technique at the right time. Here's your toolkit:

### Move Static Values Outside Components

If the value never changes, define it outside the component:

```tsx
// ✅ Defined once, never recreated
const DEFAULT_FILTERS = {
  category: 'all',
  sortBy: 'date',
  ascending: true,
};

const CHART_OPTIONS = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { position: 'top' as const },
  },
};

function Dashboard() {
  return (
    <div>
      <FilterPanel config={DEFAULT_FILTERS} />
      <Chart options={CHART_OPTIONS} />
    </div>
  );
}
```

### `useMemo` for Expensive Computations

Use `useMemo` when you're doing work that you genuinely don't want to repeat:

```tsx
function ProductGrid({ products, filters, sortBy }: Props) {
  // ✅ Only recompute when inputs change
  const filteredAndSorted = useMemo(() => {
    return products
      .filter((product) => matchesFilters(product, filters))
      .sort((a, b) => compareBy(a, b, sortBy));
  }, [products, filters, sortBy]);

  return (
    <Grid>
      {filteredAndSorted.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </Grid>
  );
}
```

### `useCallback` for Function Stability

Use `useCallback` when the function identity affects child component rendering:

```tsx
function DataTable({ data }: { data: TableRow[] }) {
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set());

  // ✅ Function identity is stable for the life of the component
  const handleRowToggle = useCallback((rowId: string) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) {
        next.delete(rowId);
      } else {
        next.add(rowId);
      }
      return next;
    });
  }, []); // No dependencies - function never changes

  return (
    <table>
      {data.map((row) => (
        <MemoizedRow
          key={row.id}
          row={row}
          isSelected={selectedRows.has(row.id)}
          onToggle={handleRowToggle}
        />
      ))}
    </table>
  );
}
```

### Extract Child Components

Sometimes the cleanest solution is to pull the state that changes often into its own component, so the parent—and every object it creates inline—stops re-rendering in the first place:

```tsx
// ❌ Every keystroke re-renders Dashboard, which recreates the config and re-renders UserChart
function Dashboard({ user }: { user: User }) {
  const [query, setQuery] = useState('');

  return (
    <div>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <UserChart user={user} config={{ showTooltips: true, animationDuration: 300 }} />
    </div>
  );
}

// ✅ The state lives in SearchBox, so typing never re-renders Dashboard or UserChart
function SearchBox() {
  const [query, setQuery] = useState('');

  return <input value={query} onChange={(e) => setQuery(e.target.value)} />;
}

function Dashboard({ user }: { user: User }) {
  return (
    <div>
      <SearchBox />
      <UserChart user={user} config={{ showTooltips: true, animationDuration: 300 }} />
    </div>
  );
}
```

## Context Value Patterns

Context is where identity stability matters most, because unstable values cause every consumer to re-render. Here are patterns that work. One thing they all share: the provider component takes `children` instead of rendering the rest of the app itself. If the component that owns the state also renders the whole tree directly, every state change re-renders that tree anyway and a stable value saves you nothing.

### Split Context by Update Frequency

Instead of one big context, split values that change at different rates:

```tsx
// ✅ Theme rarely changes - separate context
const ThemeContext = createContext<{
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}>(null!);

// ✅ User data changes more frequently - separate context
const UserContext = createContext<{
  user: User | null;
  updateUser: (data: Partial<User>) => void;
}>(null!);

function AppProviders({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [user, setUser] = useState<User | null>(null);

  // ✅ Stable theme context value
  const themeValue = useMemo(
    () => ({
      theme,
      toggleTheme: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
    }),
    [theme],
  );

  // ✅ Stable user context value
  const userValue = useMemo(
    () => ({
      user,
      updateUser: (data: Partial<User>) => setUser((prev) => (prev ? { ...prev, ...data } : null)),
    }),
    [user],
  );

  return (
    <ThemeContext.Provider value={themeValue}>
      <UserContext.Provider value={userValue}>{children}</UserContext.Provider>
    </ThemeContext.Provider>
  );
}
```

### Use Reducers for Complex State

When context manages complex state with multiple update patterns, reducers provide stable dispatch functions. Put `dispatch` in its own context and components that only _send_ actions never re-render when the state changes:

```tsx
type AppState = {
  user: User | null;
  settings: Settings;
  notifications: Notification[];
};

type AppAction =
  | { type: 'SET_USER'; user: User }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<Settings> }
  | { type: 'ADD_NOTIFICATION'; notification: Notification };

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_USER':
      return { ...state, user: action.user };
    case 'UPDATE_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case 'ADD_NOTIFICATION':
      return {
        ...state,
        notifications: [...state.notifications, action.notification],
      };
    default:
      return state;
  }
}

const AppStateContext = createContext<AppState>(null!);
const AppDispatchContext = createContext<Dispatch<AppAction>>(null!);

function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(appReducer, {
    user: null,
    settings: {},
    notifications: [],
  });

  // ✅ dispatch is always stable - no useMemo needed!
  // `state` only gets a new identity when the reducer actually returns new state
  return (
    <AppDispatchContext.Provider value={dispatch}>
      <AppStateContext.Provider value={state}>{children}</AppStateContext.Provider>
    </AppDispatchContext.Provider>
  );
}
```

## Common Anti-Patterns to Avoid

### Don't Memoize Everything

The cure can be worse than the disease. Only memoize when there's a real performance benefit:

```tsx
// ❌ Unnecessary memoization for simple values
const userName = useMemo(() => user?.name ?? 'Guest', [user]);
const isLoggedIn = useMemo(() => !!user, [user]);

// ✅ Simple derivations don't need memoization
const userName = user?.name ?? 'Guest';
const isLoggedIn = !!user;
```

### Don't Memoize Props You Pass Down Immediately

If you're just passing memoized values as props, you might not need the memoization:

```tsx
// ❌ Memoizing just to pass down immediately
function Parent({ data }: { data: Item[] }) {
  const sortedData = useMemo(() => [...data].sort((a, b) => a.name.localeCompare(b.name)), [data]);

  return <Child data={sortedData} />;
}

// ✅ Let the child decide if it needs memoization
function Parent({ data }: { data: Item[] }) {
  return <Child data={data} />;
}

const Child = React.memo(({ data }: { data: Item[] }) => {
  // Copy before sorting—`sort` mutates in place, and props must never be mutated
  const sortedData = useMemo(() => [...data].sort((a, b) => a.name.localeCompare(b.name)), [data]);

  return <div>{/* render sorted data */}</div>;
});
```

### Don't Over-Extract Dependencies

Including more dependencies than necessary defeats the purpose:

```tsx
// ❌ Too many dependencies
const expensiveValue = useMemo(() => {
  return data.filter((item) => item.category === selectedCategory);
}, [data, selectedCategory, user, theme, router]);
//     ^^^ user, theme, router don't affect the computation!

// ✅ Only include what actually matters
const expensiveValue = useMemo(() => {
  return data.filter((item) => item.category === selectedCategory);
}, [data, selectedCategory]);
```

## Debugging Identity Issues

When you suspect identity instability is causing performance problems, here's how to track it down:

### Use React DevTools Profiler

The Profiler shows you which components are re-rendering and why:

1. Install React DevTools browser extension
2. Open the Profiler tab
3. Click "Start profiling"
4. Interact with your app
5. Look for components that render more than expected

### Add Debug Logs

Temporarily log when expensive operations run:

```tsx
const expensiveComputation = useMemo(() => {
  console.log('🔄 Recomputing expensive value');
  return data.reduce((acc, item) => {
    // expensive work
    return acc + item.value;
  }, 0);
}, [data]);
```

### Use why-did-you-render

The [`why-did-you-render`](https://github.com/welldone-software/why-did-you-render) library can automatically detect and log unnecessary re-renders:

```tsx
// Install: npm install @welldone-software/why-did-you-render

// In development only:
if (process.env.NODE_ENV === 'development') {
  const whyDidYouRender = require('@welldone-software/why-did-you-render');
  whyDidYouRender(React, {
    trackAllPureComponents: true,
  });
}

// Then flag components you want to monitor:
const MyComponent = React.memo(() => <div>Hello</div>);
MyComponent.whyDidYouRender = true;
```

## Real-World Example: Shopping Cart

Let's put it all together with a realistic shopping cart example that demonstrates both problems and solutions:

```tsx
// ❌ Problematic version with identity issues
function ShoppingApp() {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [discounts, setDiscounts] = useState<Discount[]>([]);

  return (
    <CartContext.Provider
      value={{
        items: cartItems,
        addItem: (item) => setCartItems((prev) => [...prev, item]),
        removeItem: (id) => setCartItems((prev) => prev.filter((i) => i.id !== id)),
        total: cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
        user,
        discounts: discounts.filter((d) => d.isActive), // New array every render!
      }}
    >
      <ShoppingCart />
    </CartContext.Provider>
  );
}
```

```tsx
// ✅ Optimized version with stable identities
type CartState = {
  items: CartItem[];
  user: User | null;
  discounts: Discount[];
};

type CartAction =
  | { type: 'ADD_ITEM'; item: CartItem }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'SET_USER'; user: User | null }
  | { type: 'SET_DISCOUNTS'; discounts: Discount[] };

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case 'ADD_ITEM':
      return { ...state, items: [...state.items, action.item] };
    case 'REMOVE_ITEM':
      return {
        ...state,
        items: state.items.filter((item) => item.id !== action.id),
      };
    case 'SET_USER':
      return { ...state, user: action.user };
    case 'SET_DISCOUNTS':
      return { ...state, discounts: action.discounts };
    default:
      return state;
  }
}

const CartDispatchContext = createContext<Dispatch<CartAction>>(null!);

function CartProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(cartReducer, {
    items: [],
    user: null,
    discounts: [],
  });

  // ✅ Memoize expensive computations
  const total = useMemo(
    () => state.items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [state.items],
  );

  const activeDiscounts = useMemo(
    () => state.discounts.filter((discount) => discount.isActive),
    [state.discounts],
  );

  // ✅ Only changes when the cart state actually changes
  const contextValue = useMemo(
    () => ({
      ...state,
      total,
      activeDiscounts,
    }),
    [state, total, activeDiscounts],
  );

  // ✅ dispatch is stable, so it gets its own context—components that only
  // dispatch actions (like an "Add to cart" button) never re-render on cart changes
  return (
    <CartDispatchContext.Provider value={dispatch}>
      <CartContext.Provider value={contextValue}>{children}</CartContext.Provider>
    </CartDispatchContext.Provider>
  );
}

function ShoppingApp() {
  return (
    <CartProvider>
      <ShoppingCart />
    </CartProvider>
  );
}
```
