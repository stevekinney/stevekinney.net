---
title: Windowing and Virtualization
description: >-
  Render only what users see. Use react-window to make 10,000-row lists fast
  without sacrificing UX or accessibility.
---

Rendering 10,000 list items in React? Your browser will politely decline with a frozen UI and a memory leak. The solution isn't to throw more RAM at the problem—it's to be smarter about what you render. Windowing (also called virtualization) renders only the items visible in the viewport, keeping your UI snappy even with massive datasets. We'll explore how to implement this with `react-window`, handle edge cases, and keep accessibility in mind while turning sluggish lists into buttery-smooth experiences.

## What is Windowing?

Windowing is like looking through a window at a massive painting—you only see the part that fits in the frame. When you scroll, you reveal different sections, but the entire painting isn't loaded into your view all at once. That would be ridiculous (and expensive).

In the context of React applications, windowing means:

1. **Only render visible items**: If your viewport shows 10 rows, render maybe 15-20 to handle smooth scrolling
2. **Mount and unmount rows on scroll**: As items scroll out of view, their components and DOM elements are removed, and new ones are mounted for the items scrolling in—so any state that lives inside a row is lost when it leaves the window
3. **Maintain scroll position**: Users should never know items are being added and removed

This technique transforms lists that would normally crash your browser into performant, responsive experiences.

## When You Need Windowing

Here are some Real World Use Cases™ where windowing becomes essential:

- **Data tables** with hundreds or thousands of rows
- **Chat applications** with long message histories
- **File explorers** with many items
- **Social media feeds** (though infinite scrolling often pairs with windowing)
- **Log viewers** displaying thousands of entries
- **Dropdown menus** with hundreds of options

The general rule: if you're rendering more than 50-100 similar items, consider windowing.

> [!TIP]
> Start measuring performance once you hit around 50 items. You might be surprised how quickly things slow down, especially on mobile devices.

## Installing react-window

We'll use `react-window`, the most popular windowing library for React. It's the successor to `react-virtualized` but with a smaller bundle size and simpler API.

```bash
npm install react-window
```

TypeScript definitions ship with the package, so there's no separate `@types` install.

> [!NOTE]
> The examples below use the `react-window` 2.x API (`List` and `Grid`). Version 1 exported `FixedSizeList` and `VariableSizeList` instead—if you see those names in older tutorials, you're looking at the previous major version.

For infinite scrolling, you'll also want:

```bash
# Loads more data as the user scrolls toward the end of the list
npm install react-window-infinite-loader
```

## Basic Fixed-Size List

Let's start with the simplest case: a list where every item has the same height.

```tsx
import { List, type RowComponentProps } from 'react-window';

interface Item {
  id: string;
  name: string;
  email: string;
}

interface RowProps {
  users: Item[];
}

// Individual row component—defined at module scope, not inside UserList
function Row({ index, style, users }: RowComponentProps<RowProps>) {
  const user = users[index];

  return (
    <div style={style} className="flex items-center border-b p-4">
      <div className="font-medium">{user.name}</div>
      <div className="ml-4 text-gray-600">{user.email}</div>
    </div>
  );
}

// Main list component
function UserList({ users }: { users: Item[] }) {
  return (
    <List
      rowComponent={Row}
      rowCount={users.length}
      rowHeight={60} // Height of each row
      rowProps={{ users }} // Extra props passed to each row
      style={{ height: 400 }} // Container height
    />
  );
}
```

Key points about this implementation:

- **`style` prop**: Always apply this to your row's root element—it positions items correctly
- **`rowProps`**: Pass your data through this prop rather than a closure. Each row receives these values as props alongside `index` and `style`, and the list re-renders rows when they change
- **Module-scope rows**: Define the row component outside the parent. A component declared inside another component is a brand-new type on every render, which forces React to remount every visible row
- **Known row height**: `rowHeight` must be known ahead of time—here it's a fixed number of pixels

## Variable-Size Lists

Real-world data rarely fits into uniform boxes. Users have different name lengths, comments vary in size, and content is dynamic. For these cases, pass a function as `rowHeight`:

```tsx
import { List, type RowComponentProps } from 'react-window';

interface Comment {
  id: string;
  author: string;
  content: string;
  timestamp: Date;
}

interface CommentRowProps {
  comments: Comment[];
}

// Calculate the height of each row. The function receives the index and your
// rowProps, so it can live at module scope too.
function getRowHeight(index: number, { comments }: CommentRowProps): number {
  const comment = comments[index];
  // Base height + content height estimation
  const baseHeight = 60; // Author info + padding
  const contentHeight = Math.ceil(comment.content.length / 50) * 20;
  return baseHeight + contentHeight;
}

function CommentRow({ index, style, comments }: RowComponentProps<CommentRowProps>) {
  const comment = comments[index];

  return (
    <div style={style} className="border-b p-4">
      <div className="text-sm font-medium text-gray-500">
        {comment.author} • {comment.timestamp.toLocaleDateString()}
      </div>
      <div className="mt-2">{comment.content}</div>
    </div>
  );
}

function CommentList({ comments }: { comments: Comment[] }) {
  return (
    <List
      rowComponent={CommentRow}
      rowCount={comments.length}
      rowHeight={getRowHeight}
      rowProps={{ comments }}
      style={{ height: 400 }}
    />
  );
}
```

> [!WARNING]
> Variable-size lists are trickier because `react-window` positions and sizes every row from the number your function returns, before the row renders. If your estimate is off, content gets clipped or rows end up with gaps. When heights really can't be derived from the data, the `useDynamicRowHeight` hook measures rendered rows instead—at the cost of some efficiency.

## Sizing the Container

Hardcoding container dimensions isn't always practical. You don't need a separate auto-sizer package for this: `List` measures itself and fills the height of its parent, so give the parent a height and leave the list's own height unset.

```tsx
function ResponsiveUserList({ users }: { users: Item[] }) {
  return (
    // Parent container—this is what determines the list's height
    <div className="h-full">
      <List rowComponent={Row} rowCount={users.length} rowHeight={60} rowProps={{ users }} />
    </div>
  );
}
```

This is particularly useful in responsive layouts where the list needs to fill available space. If you server-render the list, pass `defaultHeight` so it knows how many rows to render before it can be measured.

## Adding Scrolling Controls

Sometimes you need programmatic scroll control—jumping to specific items, smooth scrolling, or restoring scroll position:

```tsx
import { useCallback } from 'react';
import { List, useListRef } from 'react-window';

function ControllableList({ users }: { users: Item[] }) {
  const listRef = useListRef(null);

  const scrollToUser = useCallback(
    (userId: string) => {
      const index = users.findIndex((user) => user.id === userId);
      if (index !== -1) {
        listRef.current?.scrollToRow({ index, align: 'center' });
      }
    },
    [users, listRef],
  );

  const scrollToTop = useCallback(() => {
    listRef.current?.scrollToRow({ index: 0, align: 'start', behavior: 'smooth' });
  }, [listRef]);

  return (
    <div>
      <div className="mb-4 space-x-2">
        <button onClick={scrollToTop} className="rounded bg-blue-500 px-4 py-2 text-white">
          Scroll to Top
        </button>
        <button
          onClick={() => scrollToUser('user-100')}
          className="rounded bg-green-500 px-4 py-2 text-white"
        >
          Jump to User 100
        </button>
      </div>

      <List
        listRef={listRef}
        rowComponent={Row}
        rowCount={users.length}
        rowHeight={60}
        rowProps={{ users }}
        style={{ height: 400 }}
      />
    </div>
  );
}
```

## Handling Loading States and Infinite Scroll

Real applications often load data incrementally. Combine windowing with infinite scrolling to handle truly massive datasets:

```tsx
import { useState, useCallback } from 'react';
import { List, type RowComponentProps } from 'react-window';
import { useInfiniteLoader } from 'react-window-infinite-loader';

interface InfiniteUserListProps {
  loadMoreUsers: (startIndex: number, stopIndex: number) => Promise<Item[]>;
}

// Row component that handles loading states—still at module scope
function UserRow({ index, style, users }: RowComponentProps<RowProps>) {
  const user = users[index];

  // Show loading skeleton for unloaded items
  if (!user) {
    return (
      <div style={style} className="flex animate-pulse items-center border-b p-4">
        <div className="h-4 w-32 rounded bg-gray-300"></div>
        <div className="ml-4 h-4 w-48 rounded bg-gray-300"></div>
      </div>
    );
  }

  return (
    <div style={style} className="flex items-center border-b p-4">
      <div className="font-medium">{user.name}</div>
      <div className="ml-4 text-gray-600">{user.email}</div>
    </div>
  );
}

function InfiniteUserList({ loadMoreUsers }: InfiniteUserListProps) {
  const [users, setUsers] = useState<Item[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasNextPage, setHasNextPage] = useState(true);

  // One extra row acts as the loading placeholder while there's more to fetch
  const rowCount = hasNextPage ? users.length + 1 : users.length;

  // Check if a row is loaded
  const isRowLoaded = useCallback(
    (index: number) => {
      return index < users.length;
    },
    [users.length],
  );

  // Load more rows
  const loadMoreRows = useCallback(
    async (startIndex: number, stopIndex: number) => {
      if (isLoading) return;

      setIsLoading(true);
      try {
        const newUsers = await loadMoreUsers(startIndex, stopIndex);
        if (newUsers.length === 0) {
          setHasNextPage(false);
        } else {
          setUsers((prev) => [...prev, ...newUsers]);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, loadMoreUsers],
  );

  const onRowsRendered = useInfiniteLoader({ isRowLoaded, loadMoreRows, rowCount });

  return (
    <List
      onRowsRendered={onRowsRendered}
      rowComponent={UserRow}
      rowCount={rowCount}
      rowHeight={60}
      rowProps={{ users }}
      style={{ height: 400 }}
    />
  );
}
```

## Performance Considerations

### Overscan Count

By default, `react-window` renders a few extra items outside the viewport to make scrolling smoother. You can tune this:

```tsx
<List
  // ... other props
  overscanCount={5} // Render 5 extra rows outside the visible area
/>
```

Higher values = smoother scrolling but more memory usage. Lower values = better memory usage but potential scroll jank.

### Memoization

You don't need to wrap row components in `memo` yourself—`react-window` memoizes the component you pass as `rowComponent` and only re-renders a row when its props actually change. Same story for `rowProps`: the list compares the values inside the object, so an inline `rowProps={{ users }}` is fine and doesn't need `useMemo`.

### Keep `rowProps` Values Stable

What does matter is the identity of each value _inside_ `rowProps`. Create a new array or function on every render and every visible row re-renders with it:

```tsx
// ❌ Bad - new array and new callback on every render
<List
  rowProps={{
    users: users.filter((user) => user.active),
    onSelect: (id: string) => select(id),
  }}
  // ... other props
/>;

// ✅ Good - the values keep their identity between renders
const activeUsers = useMemo(() => users.filter((user) => user.active), [users]);
const onSelect = useCallback((id: string) => select(id), [select]);

<List
  rowProps={{ users: activeUsers, onSelect }}
  // ... other props
/>;
```

## Accessibility Considerations

Windowing can break screen reader navigation since DOM elements are constantly being added and removed—a screen reader can only count the rows that exist in the DOM. `react-window` helps here: `List` renders with `role="list"`, and each row receives an `ariaAttributes` prop to spread onto its root element:

```tsx
function AccessibleRow({ ariaAttributes, index, style, users }: RowComponentProps<RowProps>) {
  const user = users[index];

  return (
    <div
      {...ariaAttributes}
      style={style}
      className="flex items-center border-b p-4"
      aria-label={`${user.name}, ${user.email}`}
    >
      <div className="font-medium">{user.name}</div>
      <div className="ml-4 text-gray-600">{user.email}</div>
    </div>
  );
}

function AccessibleUserList({ users }: { users: Item[] }) {
  return (
    <List
      aria-label={`List of ${users.length} users`}
      rowComponent={AccessibleRow}
      rowCount={users.length}
      rowHeight={60}
      rowProps={{ users }}
      style={{ height: 400 }}
    />
  );
}
```

Key accessibility attributes:

- `role="list"` on the list and `role="listitem"` on each row (via `ariaAttributes`) for semantic structure
- `aria-setsize` and `aria-posinset` (also in `ariaAttributes`) help screen readers understand position within the full list, not just the rendered slice
- `aria-label` provides context for the entire list—extra HTML attributes on `List` are passed through to its root element

If you spread `ariaAttributes`, do it on every row—loading placeholders included.

## Common Pitfalls

### Incorrect Height Calculations

Variable-size lists are particularly sensitive to height miscalculations:

```tsx
// ❌ Bad - a different answer every time the list asks
function getRowHeight(index: number) {
  return Math.random() * 100; // Unpredictable heights
}

// ✅ Good - deterministic height calculation
function getRowHeight(index: number, { items }: { items: Article[] }) {
  const item = items[index];
  const baseHeight = 40;
  const contentLines = Math.ceil(item.content.length / CHARS_PER_LINE);
  return baseHeight + contentLines * LINE_HEIGHT;
}
```

### Forgetting the Style Prop

Every row component must apply the `style` prop:

```tsx
// ❌ Bad - missing style prop
function Row({ index, users }: RowComponentProps<RowProps>) {
  return <div>{users[index].name}</div>;
}

// ✅ Good - style prop applied
function Row({ index, style, users }: RowComponentProps<RowProps>) {
  return <div style={style}>{users[index].name}</div>;
}
```

### Memory Leaks in Row Components

Rows mount and unmount constantly as the user scrolls, so a missing cleanup gets multiplied quickly. Avoid creating event listeners or subscriptions in row components without cleanup:

```tsx
// ❌ Bad - potential memory leak
function Row({ index, style, users }: RowComponentProps<RowProps>) {
  const { id, name } = users[index];

  useEffect(() => {
    const subscription = subscribe(id);
    // Missing cleanup!
  }, [id]);

  return <div style={style}>{name}</div>;
}

// ✅ Good - proper cleanup
function Row({ index, style, users }: RowComponentProps<RowProps>) {
  const { id, name } = users[index];

  useEffect(() => {
    const subscription = subscribe(id);
    return () => subscription.unsubscribe();
  }, [id]);

  return <div style={style}>{name}</div>;
}
```

## When Not to Use Windowing

Windowing isn't always the right solution:

- **Small lists** (< 50 items): The complexity usually isn't worth it
- **Lists with complex interactions**: Drag-and-drop, multi-selection across large ranges
- **When you need all items in DOM**: Some third-party libraries expect all elements to be present
- **SEO-critical content**: Search engines can't index virtualized content
