---
title: Useactionstate Performance
description: 'Use React 19 useActionState to centralize form mutation state (pending, success, error) and replace scattered loading/error handlers with one lifecycle flow.'
---

Forms and mutations are where React apps traditionally become sluggish and confusing. React 19's `useActionState` hook elegantly solves the coordination problem of managing pending, success, and error states while keeping your components performant. Instead of scattered `useState` calls and manual loading flags, you get a single hook that handles the entire mutation lifecycle—the result, the pending flag, and the order in which submissions run.

`useActionState` is React 19's answer to the common pattern of wrapping async operations in loading states, error handling, and optimistic updates. It replaces the verbose dance of multiple `useState` hooks with a streamlined API that coordinates server actions, form submissions, and async mutations. Think of it as `useState` with superpowers specifically designed for actions that change data.

## The Traditional Approach (And Why It's Painful)

Before diving into `useActionState`, let's look at what we used to do. Here's the typical pattern for handling a form submission with loading and error states:

```tsx
// ❌ The old way: verbose and error-prone
function UserForm() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const handleSubmit = async (formData: FormData) => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await createUser(formData);
      setUser(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form action={handleSubmit}>
      {/* Form fields... */}
      {error && <div className="error">{error}</div>}
      <button disabled={isLoading}>{isLoading ? 'Creating...' : 'Create User'}</button>
    </form>
  );
}
```

This approach has several problems:

1. **Scattered state**: Three pieces of state that you have to keep in sync by hand
2. **Boilerplate everywhere**: The same loading/error pattern repeated across components
3. **Race conditions**: Fast users can trigger multiple submissions
4. **Inconsistent UX**: Different loading states across your app

## Enter `useActionState`

`useActionState` consolidates this entire pattern into a single hook that manages the complete action lifecycle:

```tsx
// ✅ The new way: one hook for the whole lifecycle
import { useActionState } from 'react';

function UserForm() {
  const [state, formAction, isPending] = useActionState(createUserAction, {
    user: null,
    error: null,
  });

  return (
    <form action={formAction}>
      <input name="name" placeholder="Name" />
      <input name="email" placeholder="Email" />

      {state.error && <div className="error">{state.error}</div>}

      <button disabled={isPending}>{isPending ? 'Creating...' : 'Create User'}</button>

      {state.user && <div>Welcome, {state.user.name}!</div>}
    </form>
  );
}
```

`useActionState` returns three things: the current state (whatever your action last returned), a function to pass to the form, and an `isPending` flag. The magic happens in the action function itself:

```tsx
async function createUserAction(
  prevState: { user: User | null; error: string | null },
  formData: FormData,
): Promise<{ user: User | null; error: string | null }> {
  try {
    const user = await createUser(formData);
    return { user, error: null };
  } catch (error) {
    return {
      user: null,
      error: error instanceof Error ? error.message : 'Failed to create user',
    };
  }
}
```

## Performance Benefits

### Less State to Coordinate

Don't expect a dramatic drop in render counts. With automatic batching, the traditional approach already renders about twice per mutation—once when the loading flag flips on, and once when the result arrives. `useActionState` does much the same: one render with `isPending` set to `true`, and one with the new state.

The real win is that there's nothing left to get out of sync. The pending flag and the result come from the same place, so you can't forget to reset a loading flag in an error path or show a stale error next to fresh data.

### Predictable Ordering

When users rapidly click submit buttons (because we've all been there), React queues each call to the action and runs them one at a time, in order. Each run receives the state returned by the one before it, so results can't arrive out of order:

```tsx
const [state, formAction, isPending] = useActionState(slowNetworkAction, initialState);
```

> [!WARNING]
> Queuing isn't deduplication. Three rapid clicks run the action three times—one after another. If a duplicate submission would be a problem, disable the submit button while `isPending` is `true`.

### One Flag for Accessible Feedback

React doesn't add any `aria-*` attributes for you, but `isPending` gives you a single, reliable value to drive them:

```tsx
<button disabled={isPending} aria-busy={isPending}>
  {isPending ? 'Saving...' : 'Save Changes'}
</button>
```

## Real-World Patterns

### Progressive Enhancement with Server Actions

`useActionState` works beautifully with React Server Components and Server Actions, providing progressive enhancement out of the box:

```tsx
// Server Action
async function updateProfileAction(
  prevState: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const name = formData.get('name') as string;
  const email = formData.get('email') as string;

  // Server-side validation
  if (!name || !email) {
    return {
      ...prevState,
      error: 'Name and email are required',
    };
  }

  try {
    const profile = await updateProfile({ name, email });
    revalidatePath('/profile'); // Update the cache
    return {
      profile,
      error: null,
      success: 'Profile updated successfully!',
    };
  } catch (error) {
    return {
      ...prevState,
      error: 'Failed to update profile',
    };
  }
}

// Client Component
function ProfileForm({ initialProfile }: { initialProfile: Profile }) {
  const [state, formAction, isPending] = useActionState(updateProfileAction, {
    profile: initialProfile,
    error: null,
    success: null,
  });

  return (
    <form action={formAction}>
      <input name="name" defaultValue={state.profile.name} placeholder="Your name" />
      <input name="email" defaultValue={state.profile.email} placeholder="your.email@example.com" />

      {state.error && <ErrorMessage>{state.error}</ErrorMessage>}
      {state.success && <SuccessMessage>{state.success}</SuccessMessage>}

      <button disabled={isPending}>{isPending ? 'Updating...' : 'Update Profile'}</button>
    </form>
  );
}
```

> [!TIP]
> Server Actions automatically work without JavaScript—your forms remain functional even if the client bundle fails to load.

### Optimistic Updates

For actions that are likely to succeed (like toggling a favorite or incrementing a counter), you can show the result before the server responds. The state from `useActionState` only changes once the action _finishes_, so pair it with `useOptimistic` for the immediate feedback:

```tsx
import { useActionState, useOptimistic } from 'react';

async function toggleFavoriteAction(
  prevState: FavoriteState,
  formData: FormData,
): Promise<FavoriteState> {
  const postId = formData.get('postId') as string;

  try {
    await toggleFavorite(postId);
    return { favorited: !prevState.favorited, error: null };
  } catch (error) {
    // Keep the previous value—React drops the optimistic one for us
    return {
      ...prevState,
      error: 'Failed to update favorite',
    };
  }
}

function FavoriteButton({ postId, initialFavorited }: FavoriteProps) {
  const [state, dispatchAction, isPending] = useActionState(toggleFavoriteAction, {
    favorited: initialFavorited,
    error: null,
  });
  const [optimisticFavorited, setOptimisticFavorited] = useOptimistic(state.favorited);

  async function formAction(formData: FormData) {
    setOptimisticFavorited((favorited) => !favorited); // Shown immediately
    return dispatchAction(formData);
  }

  return (
    <form action={formAction}>
      <input type="hidden" name="postId" value={postId} />
      <button className={optimisticFavorited ? 'favorited' : 'not-favorited'}>
        {optimisticFavorited ? '❤️' : '🤍'}
        {isPending && ' (saving...)'}
      </button>
      {state.error && <span className="error">{state.error}</span>}
    </form>
  );
}
```

The optimistic value only lives while the action is pending. When it settles, the button shows `state.favorited` again—flipped on success, unchanged (with an error message) on failure.

### Complex State Transitions

For more sophisticated workflows, your action can return detailed state that drives different UI states:

```tsx
type CheckoutState = {
  step: 'idle' | 'validating' | 'processing' | 'complete' | 'error';
  order: Order | null;
  error: string | null;
  validationErrors: Record<string, string>;
};

async function processCheckoutAction(
  prevState: CheckoutState,
  formData: FormData,
): Promise<CheckoutState> {
  // Validation step
  const validation = validateCheckoutForm(formData);
  if (!validation.success) {
    return {
      ...prevState,
      step: 'error',
      validationErrors: validation.errors,
    };
  }

  // Processing step
  try {
    const order = await processPayment(formData);
    return {
      step: 'complete',
      order,
      error: null,
      validationErrors: {},
    };
  } catch (error) {
    return {
      ...prevState,
      step: 'error',
      error: 'Payment failed. Please try again.',
    };
  }
}
```

## Common Patterns and Best Practices

### Type Safety with Discriminated Unions

Structure your action state as a discriminated union for better type safety and clearer state transitions:

```tsx
type ActionState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: User }
  | { status: 'error'; error: string };

async function createUserAction(prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await createUser(formData);
    return { status: 'success', data: user };
  } catch (error) {
    return {
      status: 'error',
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
```

### Dispatching Outside a Form with `startTransition`

For actions that don't involve forms, call the dispatch function yourself—inside `startTransition`, so React treats it as part of an Action and `isPending` updates correctly:

```tsx
import { startTransition, useActionState } from 'react';

function UserList() {
  const [state, dispatchAction, isPending] = useActionState(fetchUsersAction, {
    users: [],
    error: null,
  });

  const refreshUsers = () => {
    startTransition(() => {
      dispatchAction(); // Trigger the action
    });
  };

  return (
    <div>
      <button onClick={refreshUsers} disabled={isPending}>
        {isPending ? 'Refreshing...' : 'Refresh Users'}
      </button>

      {state.error && <ErrorMessage>{state.error}</ErrorMessage>}
      <UserTable users={state.users} />
    </div>
  );
}
```

> [!WARNING]
> Don't overuse `useActionState` for simple synchronous state updates. Stick to regular `useState` for client-only state that doesn't involve async operations.

### Testing Actions

Testing `useActionState` is straightforward since actions are just async functions:

```tsx
import { describe, it, expect, vi } from 'vitest';
import { createUser } from './api';
import { createUserAction } from './actions';

// Replace the real API module with a mock
vi.mock('./api', () => ({ createUser: vi.fn() }));

describe('createUserAction', () => {
  it('should return success state on valid input', async () => {
    vi.mocked(createUser).mockResolvedValue({ id: '1', name: 'John' });

    const formData = new FormData();
    formData.set('name', 'John');
    formData.set('email', 'john@example.com');

    const result = await createUserAction({ user: null, error: null }, formData);

    expect(result.user).toEqual({ id: '1', name: 'John' });
    expect(result.error).toBeNull();
  });

  it('should return error state on failure', async () => {
    vi.mocked(createUser).mockRejectedValue(new Error('Network error'));

    const formData = new FormData();
    formData.set('name', 'John');

    const result = await createUserAction({ user: null, error: null }, formData);

    expect(result.user).toBeNull();
    expect(result.error).toBe('Network error');
  });
});
```

## Migration Strategy

Moving from traditional patterns to `useActionState` can be done incrementally:

### Step 1: Identify Action Components

Look for components with this pattern:

- Multiple `useState` calls for loading, error, and data
- Async functions that update multiple state variables
- Form submissions with loading states

### Step 2: Extract Action Functions

Move your async logic into standalone action functions:

```tsx
// Before
const handleSubmit = async (data) => {
  setLoading(true);
  setError(null);
  try {
    const result = await api.createUser(data);
    setUser(result);
  } catch (err) {
    setError(err.message);
  } finally {
    setLoading(false);
  }
};

// After
async function createUserAction(prevState, formData) {
  try {
    const result = await api.createUser(formData);
    return { user: result, error: null };
  } catch (error) {
    return { user: null, error: error.message };
  }
}
```

### Step 3: Replace State Management

Swap your multiple `useState` hooks for a single `useActionState`:

```tsx
// Before
const [loading, setLoading] = useState(false);
const [error, setError] = useState(null);
const [user, setUser] = useState(null);

// After
const [state, formAction, isPending] = useActionState(createUserAction, {
  user: null,
  error: null,
});
```

## Performance Considerations

### When to Use `useActionState`

`useActionState` shines for:

- **Form submissions** with validation and error handling
- **Server Actions** that need progressive enhancement
- **Mutations** that affect server state
- **Actions** with complex state transitions

### When to Stick with `useState`

Keep using `useState` for:

- **Simple synchronous updates** (toggling UI, updating form fields)
- **Client-only state** that doesn't involve network requests
- **High-frequency updates** where action overhead isn't worth it

### Memory and Bundle Size

`useActionState` adds minimal overhead—it's essentially a specialized `useReducer` whose reducer can be async and perform side effects. It ships as part of React, so there's no extra dependency to install.
