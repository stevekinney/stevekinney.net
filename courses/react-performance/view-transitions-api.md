---
title: View Transitions API for React
description: >-
  Create smooth, native-like page transitions in React apps using the View
  Transitions API
---

Your React app navigates instantly thanks to client-side routing. But instant isn't always better. When a page changes abruptly, users lose context. They don't see how the old page relates to the new one. They experience what designers call "cognitive load"—that jarring moment where their brain has to reorient itself.

Native mobile apps solved this years ago with smooth transitions that guide the eye from one state to the next. Now, the View Transitions API brings that same power to the web. Imagine product images that smoothly grow into detailed views. Navigation that slides naturally between pages. State changes that feel intentional, not jarring.

Let's transform your React app's navigation from functional to delightful, using the View Transitions API to create transitions that aren't just smooth—they're meaningful.

## Understanding View Transitions API

The View Transitions API captures snapshots and animates between them:

```typescript
interface ViewTransition {
  ready: Promise<void>; // Resolves when transition is ready
  finished: Promise<void>; // Resolves when transition completes
  updateCallbackDone: Promise<void>; // Resolves when DOM update is done
  skipTransition(): void; // Skip the transition
}

// Basic usage
if (document.startViewTransition) {
  document.startViewTransition(() => {
    // Update the DOM
    updateDOM();
  });
} else {
  // Fallback for browsers without support
  updateDOM();
}
```

## React Integration Patterns

There are two ways to get view transitions in a React app, and you pick one—they don't mix. You can let React drive the transition for you, or you can call `document.startViewTransition` yourself.

### Basic React Router Integration

As of React 19.3, the `<ViewTransition>` component is stable. You wrap the part of the tree that should animate, and React calls `startViewTransition` for you whenever an update inside it comes from a Transition (`startTransition`, `useDeferredValue`, or a `<Suspense>` reveal). React Router wraps navigations in `startTransition` by default, so a `<ViewTransition>` around the outlet in a shared layout route is usually all it takes. Two caveats: don't set `useTransitions={false}` on the router, and browser Back/Forward navigations may not animate, because React skips view transitions for synchronous `popstate` updates:

```tsx
import { ViewTransition } from 'react';
import { Link, Outlet } from 'react-router';

export default function PageLayout() {
  return (
    <>
      <nav>
        <Link to="/">Home</Link>
        <Link to="/about">About</Link>
      </nav>
      <ViewTransition>
        <main>
          <Outlet />
        </main>
      </ViewTransition>
    </>
  );
}
```

> [!WARNING] Don't mix the two approaches
> When you use `<ViewTransition>`, React calls `startViewTransition` itself—don't call it yourself as well. React will interrupt any other view transition running on the page, and a `flushSync` in the middle of React's sequence makes it skip the animation.

If you're on an older version of React, React Router has its own `viewTransition` option that wraps the navigation in `document.startViewTransition` for you. It's deprecated in favor of `<ViewTransition>`, but it still works. It's only available in Framework and Data modes (a router created with `createBrowserRouter` and `RouterProvider`), not with a plain `<BrowserRouter>`:

```typescript
import { useNavigate } from 'react-router';

const useViewTransition = () => {
  const navigate = useNavigate();

  const navigateWithTransition = useCallback((to: string) => {
    navigate(to, { viewTransition: true });
  }, [navigate]);

  return { navigateWithTransition };
};

// Usage in component
const NavigationLink: React.FC<{ to: string; children: React.ReactNode }> = ({
  to,
  children
}) => {
  const { navigateWithTransition } = useViewTransition();

  return (
    <button onClick={() => navigateWithTransition(to)}>
      {children}
    </button>
  );
};
```

### Advanced Transition Manager

The rest of this lesson uses the low-level API directly, which is worth understanding even if React ends up calling it for you. One rule matters more than the others: the browser captures the "after" state once your callback has returned—or, if it returns a promise, once that promise fulfills (a rejection abandons the transition). A plain `setState` only _schedules_ a render, so React state updates inside the callback need `flushSync` from `react-dom` to make sure the DOM has actually changed by then.

```typescript
class ViewTransitionManager {
  private currentTransition: ViewTransition | null = null;
  private transitionQueue: Array<() => void> = [];

  async startTransition(
    updateDOM: () => void | Promise<void>,
    options?: TransitionOptions,
  ): Promise<void> {
    // Skip if no support
    if (!document.startViewTransition) {
      await updateDOM();
      return;
    }

    // Apply transition class names
    if (options?.className) {
      document.documentElement.classList.add(options.className);
    }

    // No need to cancel a running transition first—starting a new one
    // makes the browser skip the old one to its end.
    const transition = document.startViewTransition(async () => {
      await updateDOM();
    });
    this.currentTransition = transition;

    try {
      // Wait for transition to be ready
      await transition.ready;

      // Apply custom animations if provided
      options?.onReady?.(transition);
    } catch (error) {
      // `ready` rejects when the transition can't begin. The update callback
      // still runs either way, so don't call updateDOM() again here.
      console.warn('View transition did not start:', error);
    }

    try {
      // Wait for transition to complete
      await transition.finished;
    } finally {
      // Cleanup
      if (options?.className) {
        document.documentElement.classList.remove(options.className);
      }

      if (this.currentTransition === transition) {
        this.currentTransition = null;

        // Process next transition in queue
        this.processQueue();
      }
    }
  }

  private processQueue() {
    const next = this.transitionQueue.shift();
    if (next) {
      next();
    }
  }

  queueTransition(transition: () => void) {
    this.transitionQueue.push(transition);
    if (!this.currentTransition) {
      this.processQueue();
    }
  }
}

interface TransitionOptions {
  className?: string;
  onReady?: (transition: ViewTransition) => void;
}

// React hook for transition manager
const useTransitionManager = () => {
  const managerRef = useRef(new ViewTransitionManager());
  return managerRef.current;
};
```

## Named View Transitions

### Implementing Shared Element Transitions

```typescript
// Mark elements for shared transitions
const SharedElement: React.FC<{
  id: string;
  transitionClass?: string;
  children: React.ReactNode;
}> = ({ id, transitionClass, children }) => {
  return (
    <div
      style={{
        // Names must be unique on the page; the class is a shared styling hook
        viewTransitionName: id,
        viewTransitionClass: transitionClass
      } as React.CSSProperties}
    >
      {children}
    </div>
  );
};

// Product grid with shared elements
const ProductGrid: React.FC = () => {
  const products = useProducts();
  const { navigateWithTransition } = useViewTransition();

  return (
    <div className="grid">
      {products.map(product => (
        <div
          key={product.id}
          onClick={() => navigateWithTransition(`/product/${product.id}`)}
        >
          <SharedElement id={`product-image-${product.id}`} transitionClass="product-image">
            <img src={product.image} alt={product.name} />
          </SharedElement>
          <SharedElement id={`product-title-${product.id}`}>
            <h3>{product.name}</h3>
          </SharedElement>
        </div>
      ))}
    </div>
  );
};

// Product detail with matching shared elements
const ProductDetail: React.FC<{ id: string }> = ({ id }) => {
  const product = useProduct(id);

  return (
    <div className="detail">
      <SharedElement id={`product-image-${id}`} transitionClass="product-image">
        <img src={product.image} alt={product.name} />
      </SharedElement>
      <SharedElement id={`product-title-${id}`}>
        <h1>{product.name}</h1>
      </SharedElement>
      <p>{product.description}</p>
    </div>
  );
};
```

### Dynamic View Transition Names

```typescript
const useDynamicTransitionName = (baseName: string, isActive: boolean) => {
  const [transitionName, setTransitionName] = useState<string | undefined>();

  useEffect(() => {
    if (isActive) {
      setTransitionName(baseName);
    } else {
      // Clear after transition completes
      const timeout = setTimeout(() => {
        setTransitionName(undefined);
      }, 500); // Match transition duration

      return () => clearTimeout(timeout);
    }
  }, [baseName, isActive]);

  return transitionName;
};

// Usage for morphing elements
const MorphingCard: React.FC<{ id: string; expanded: boolean }> = ({
  id,
  expanded
}) => {
  const transitionName = useDynamicTransitionName(`card-${id}`, true);

  return (
    <div
      className={expanded ? 'card-expanded' : 'card-collapsed'}
      style={{ viewTransitionName: transitionName } as React.CSSProperties}
    >
      {/* Card content */}
    </div>
  );
};
```

## Custom CSS Animations

### Defining Transition Animations

```css
/* Default cross-fade animation */
::view-transition-old(root) {
  animation: fade-out 0.3s ease-out;
}

::view-transition-new(root) {
  animation: fade-in 0.3s ease-out;
}

/* Slide transitions for navigation */
.transition-forward::view-transition-old(root) {
  animation: slide-out-left 0.3s ease-out;
}

.transition-forward::view-transition-new(root) {
  animation: slide-in-right 0.3s ease-out;
}

.transition-back::view-transition-old(root) {
  animation: slide-out-right 0.3s ease-out;
}

.transition-back::view-transition-new(root) {
  animation: slide-in-left 0.3s ease-out;
}

/* Shared element transitions: every image has its own name (product-image-1,
   product-image-2, …), so target them through their view-transition-class */
::view-transition-group(.product-image) {
  animation-duration: 0.4s;
  animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
}

/* Morph animation for shared elements */
@keyframes morph {
  from {
    border-radius: 8px;
  }
  to {
    border-radius: 0;
  }
}

::view-transition-image-pair(.product-image) {
  animation: morph 0.4s;
}

/* Stagger animations for lists */
::view-transition-group(list-item-1) {
  animation-delay: 0ms;
}
::view-transition-group(list-item-2) {
  animation-delay: 50ms;
}
::view-transition-group(list-item-3) {
  animation-delay: 100ms;
}
```

### Programmatic Animation Control

```typescript
const useAnimatedTransition = () => {
  const applyTransition = useCallback(async (
    updateDOM: () => void,
    animation: AnimationConfig
  ) => {
    if (!document.startViewTransition) {
      updateDOM();
      return;
    }

    const transition = document.startViewTransition(updateDOM);

    try {
      await transition.ready;
    } catch {
      // The transition couldn't start; the DOM update still happened
      return;
    }

    // The pseudo-elements aren't in the DOM, so querySelector can't find them.
    // Animate them through the root element with the pseudoElement option.
    document.documentElement.animate(animation.old.keyframes, {
      ...animation.old.options,
      pseudoElement: '::view-transition-old(root)'
    });

    document.documentElement.animate(animation.new.keyframes, {
      ...animation.new.options,
      pseudoElement: '::view-transition-new(root)'
    });

    await transition.finished;
  }, []);

  return { applyTransition };
};

interface AnimationConfig {
  old: {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
  };
  new: {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
  };
}

// Usage example
import { flushSync } from 'react-dom';

const CustomTransition: React.FC = () => {
  const { applyTransition } = useAnimatedTransition();
  const [state, setState] = useState('initial');

  const handleTransition = () => {
    applyTransition(
      // flushSync makes React commit before the browser takes the new snapshot
      () => flushSync(() => setState('updated')),
      {
        old: {
          keyframes: [
            { opacity: 1, transform: 'scale(1) rotate(0deg)' },
            { opacity: 0, transform: 'scale(0.8) rotate(-10deg)' }
          ],
          options: { duration: 300, easing: 'ease-out' }
        },
        new: {
          keyframes: [
            { opacity: 0, transform: 'scale(1.2) rotate(10deg)' },
            { opacity: 1, transform: 'scale(1) rotate(0deg)' }
          ],
          options: { duration: 300, easing: 'ease-out' }
        }
      }
    );
  };

  return <div onClick={handleTransition}>{state}</div>;
};
```

## Performance Optimization

### Reducing Paint Complexity

```typescript
const OptimizedTransition: React.FC = () => {
  const [page, setPage] = useState('home');

  const prepareForTransition = useCallback(() => {
    // Reduce paint complexity before transition
    document.body.classList.add('transitioning');

    // Disable animations on non-critical elements
    document.querySelectorAll('.animation-heavy').forEach(el => {
      (el as HTMLElement).style.animation = 'none';
    });
  }, []);

  const cleanupAfterTransition = useCallback(() => {
    document.body.classList.remove('transitioning');

    // Re-enable animations
    document.querySelectorAll('.animation-heavy').forEach(el => {
      (el as HTMLElement).style.animation = '';
    });
  }, []);

  const optimizedNavigate = useCallback(async (to: string) => {
    if (!document.startViewTransition) {
      setPage(to);
      return;
    }

    prepareForTransition();

    try {
      const transition = document.startViewTransition(() => {
        flushSync(() => setPage(to));
      });

      await transition.finished;
    } finally {
      cleanupAfterTransition();
    }
  }, [prepareForTransition, cleanupAfterTransition]);

  return (
    <>
      <NavigationMenu onNavigate={optimizedNavigate} />
      <Page name={page} />
    </>
  );
};
```

### Conditional Transitions Based on Device

```typescript
const useAdaptiveTransitions = () => {
  const [transitionsEnabled, setTransitionsEnabled] = useState(true);

  useEffect(() => {
    // Check device capabilities
    const checkCapabilities = () => {
      // Disable on low-end devices
      const memory = (navigator as any).deviceMemory;
      if (memory && memory < 4) {
        setTransitionsEnabled(false);
        return;
      }

      // Disable on slow connections
      const connection = (navigator as any).connection;
      if (connection?.saveData || connection?.effectiveType === '2g') {
        setTransitionsEnabled(false);
        return;
      }

      // Check for reduced motion preference
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      setTransitionsEnabled(!prefersReducedMotion);
    };

    checkCapabilities();

    // Listen for changes
    window
      .matchMedia('(prefers-reduced-motion: reduce)')
      .addEventListener('change', checkCapabilities);

    return () => {
      window
        .matchMedia('(prefers-reduced-motion: reduce)')
        .removeEventListener('change', checkCapabilities);
    };
  }, []);

  // `update` is whatever changes the view—a setState call, a store dispatch, etc.
  const runTransition = useCallback(
    (update: () => void) => {
      if (transitionsEnabled && document.startViewTransition) {
        document.startViewTransition(() => flushSync(update));
      } else {
        update();
      }
    },
    [transitionsEnabled],
  );

  return { runTransition, transitionsEnabled };
};
```

> [!NOTE] Full page navigations are different
> `document.startViewTransition` only animates updates within the current document. Setting `window.location.href` inside the callback just unloads the page—nothing animates. For navigations between real pages on the same origin, both documents opt in from CSS instead:
>
> ```css
> @view-transition {
>   navigation: auto;
> }
> ```

## Fallback Strategies

### Progressive Enhancement

```typescript
class TransitionFallback {
  private supportsViewTransitions = 'startViewTransition' in document;
  private fallbackStrategy: 'css' | 'js' | 'none';

  constructor() {
    this.fallbackStrategy = this.detectFallbackStrategy();
  }

  private detectFallbackStrategy(): 'css' | 'js' | 'none' {
    if (this.supportsViewTransitions) return 'none';

    // Check for CSS animation support
    const animationSupport = 'animation' in document.documentElement.style;
    if (animationSupport) return 'css';

    // Check for requestAnimationFrame
    if ('requestAnimationFrame' in window) return 'js';

    return 'none';
  }

  // For React state, pass an update that's wrapped in flushSync
  async transition(updateDOM: () => void, options?: TransitionOptions) {
    switch (this.fallbackStrategy) {
      case 'none':
        // Use native View Transitions
        if (document.startViewTransition) {
          await document.startViewTransition(updateDOM).finished;
        } else {
          updateDOM();
        }
        break;

      case 'css':
        await this.cssFallback(updateDOM, options);
        break;

      case 'js':
        await this.jsFallback(updateDOM, options);
        break;

      default:
        updateDOM();
    }
  }

  private async cssFallback(updateDOM: () => void, options?: TransitionOptions) {
    const container = document.getElementById('root');
    if (!container) {
      updateDOM();
      return;
    }

    // Add transition class
    container.classList.add('transitioning-out');

    // Wait for animation
    await new Promise((resolve) => setTimeout(resolve, 300));

    // Update DOM
    updateDOM();

    // Transition in
    container.classList.remove('transitioning-out');
    container.classList.add('transitioning-in');

    // Cleanup
    await new Promise((resolve) => setTimeout(resolve, 300));
    container.classList.remove('transitioning-in');
  }

  private async jsFallback(updateDOM: () => void, options?: TransitionOptions) {
    const container = document.getElementById('root');
    if (!container) {
      updateDOM();
      return;
    }

    // Fade out
    await this.animate(container, [{ opacity: '1' }, { opacity: '0' }], { duration: 300 });

    // Update DOM
    updateDOM();

    // Fade in
    await this.animate(container, [{ opacity: '0' }, { opacity: '1' }], { duration: 300 });
  }

  private animate(
    element: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ): Promise<void> {
    return new Promise((resolve) => {
      const animation = element.animate(keyframes, options);
      animation.onfinish = () => resolve();
    });
  }
}
```

## Integration with State Management

### Redux Integration

```typescript
const useReduxTransition = () => {
  const dispatch = useDispatch();

  const dispatchWithTransition = useCallback(async (action: AnyAction) => {
    if (!document.startViewTransition) {
      dispatch(action);
      return;
    }

    const transition = document.startViewTransition(() => {
      // Flush the resulting re-render before the browser snapshots the new state
      flushSync(() => dispatch(action));
    });

    try {
      await transition.finished;
    } catch (error) {
      console.error('Transition failed:', error);
    }
  }, [dispatch]);

  return { dispatchWithTransition };
};

// Usage in component
const TodoList: React.FC = () => {
  const todos = useSelector(selectTodos);
  const { dispatchWithTransition } = useReduxTransition();

  const handleComplete = (id: string) => {
    dispatchWithTransition(completeTodo(id));
  };

  return (
    <ul>
      {todos.map(todo => (
        <li
          key={todo.id}
          style={{ viewTransitionName: `todo-${todo.id}` } as React.CSSProperties}
        >
          <button onClick={() => handleComplete(todo.id)}>
            {todo.text}
          </button>
        </li>
      ))}
    </ul>
  );
};
```

## Best Practices Checklist

✅ **Design meaningful transitions:**

- Use shared elements for continuity
- Match transition direction to user intent
- Keep durations under 400ms

✅ **Optimize for performance:**

- Reduce paint complexity during transitions
- Use will-change sparingly
- Disable on low-end devices

✅ **Provide fallbacks:**

- Feature detect View Transitions API
- Implement CSS/JS fallbacks
- Respect prefers-reduced-motion

✅ **Test thoroughly:**

- Test on various devices
- Monitor transition performance
- Ensure accessibility

✅ **Use transitions purposefully:**

- Guide user attention
- Maintain spatial context
- Communicate state changes
