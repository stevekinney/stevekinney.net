---
title: Advanced Animation Performance Techniques
description: 'Build performant React animations with Intersection Observer, the Web Animations API, and careful cleanup.'
---

Once you've mastered the fundamentals of React animation performance, these advanced techniques will help you create sophisticated, high-performance animations that scale to complex applications. These patterns are essential for applications with heavy animation requirements or performance-critical interactions.

## Advanced Animation Techniques

### Intersection Observer for Performance

```tsx
// Performance-conscious animation with Intersection Observer
function useInViewAnimation(threshold = 0.1) {
  const [isVisible, setIsVisible] = useState(false);
  const elementRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          // Stop observing once animation is triggered
          observer.disconnect();
        }
      },
      {
        threshold,
        // Add margin to trigger animation before element is fully visible
        rootMargin: '50px 0px',
      },
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, [threshold]);

  return { isVisible, elementRef };
}

// Animated component that only animates when in view
function LazyAnimatedCard({ children }: { children: React.ReactNode }) {
  const { isVisible, elementRef } = useInViewAnimation();

  return (
    <div ref={elementRef} className={`animated-card ${isVisible ? 'animated-card--visible' : ''}`}>
      {children}
    </div>
  );
}

// CSS for the lazy animation
const lazyAnimationStyles = `
.animated-card {
  opacity: 0;
  transform: translateY(50px);
  transition: opacity 0.6s cubic-bezier(0.4, 0, 0.2, 1),
              transform 0.6s cubic-bezier(0.4, 0, 0.2, 1);
}

.animated-card--visible {
  opacity: 1;
  transform: translateY(0);
}
`;
```

### Web Animations API Integration

```tsx
// High-performance animations with Web Animations API
function useWebAnimation() {
  const elementRef = useRef<HTMLElement>(null);

  const animate = useCallback((keyframes: Keyframe[], options: KeyframeAnimationOptions = {}) => {
    if (!elementRef.current) return;

    const animation = elementRef.current.animate(keyframes, {
      duration: 300,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
      fill: 'forwards',
      ...options,
    });

    return animation;
  }, []);

  const fadeIn = useCallback(() => {
    return animate([
      { opacity: 0, transform: 'scale(0.9)' },
      { opacity: 1, transform: 'scale(1)' },
    ]);
  }, [animate]);

  const slideUp = useCallback(() => {
    return animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }]);
  }, [animate]);

  const pulse = useCallback(() => {
    return animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }],
      {
        duration: 600,
        iterations: 3,
      },
    );
  }, [animate]);

  return {
    elementRef,
    animate,
    fadeIn,
    slideUp,
    pulse,
  };
}

// Component using Web Animations API
function WebAnimatedButton({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  const { elementRef, pulse, fadeIn } = useWebAnimation();
  const [isLoading, setIsLoading] = useState(false);

  const handleClick = async () => {
    if (isLoading) return;

    setIsLoading(true);

    // Play pulse animation
    const animation = pulse();

    if (animation) {
      // Wait for animation to complete
      await animation.finished;
    }

    onClick();
    setIsLoading(false);
  };

  useEffect(() => {
    // Fade in on mount
    fadeIn();
  }, [fadeIn]);

  return (
    <button
      ref={elementRef}
      onClick={handleClick}
      disabled={isLoading}
      className="web-animated-button"
    >
      {isLoading ? 'Loading...' : children}
    </button>
  );
}
```

## Testing Animation Performance

```tsx
// Animation performance testing utilities
class AnimationTester {
  async testAnimationPerformance(
    component: React.ComponentType<any>,
    props: any,
    animationTrigger: () => void,
    duration: number = 1000,
  ): Promise<{
    averageFPS: number;
    frameDrops: number;
    grade: string;
    recommendations: string[];
  }> {
    const container = document.createElement('div');
    document.body.appendChild(container);

    // Setup performance monitoring
    const monitor = new AnimationPerformanceMonitor();
    let frameDrops = 0;

    // The callback only fires for slow frames (below warningThreshold), so use it to count drops—
    // the monitor keeps its own rolling window of recent samples (120 by default) for the average.
    monitor.startMonitoring((fps) => {
      if (fps < 30) frameDrops++;
    });

    const root = ReactDOM.createRoot(container);

    try {
      // Render component
      root.render(React.createElement(component, props));

      // Wait for initial render
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Trigger animation
      animationTrigger();

      // Monitor for specified duration
      await new Promise((resolve) => setTimeout(resolve, duration));

      monitor.stopMonitoring();

      const averageFPS = monitor.getAverageFPS();
      const grade = monitor.getPerformanceGrade();

      const recommendations = this.generateRecommendations(averageFPS, frameDrops);

      return {
        averageFPS,
        frameDrops,
        grade,
        recommendations,
      };
    } finally {
      monitor.stopMonitoring();
      root.unmount();
      document.body.removeChild(container);
    }
  }

  private generateRecommendations(averageFPS: number, frameDrops: number): string[] {
    const recommendations: string[] = [];

    if (averageFPS < 45) {
      recommendations.push('Consider using transform/opacity instead of layout properties');
      recommendations.push('Reduce animation complexity or duration');
    }

    if (frameDrops > 10) {
      recommendations.push(
        'Too many dropped frames - check for expensive operations during animation',
      );
    }

    if (averageFPS < 30) {
      recommendations.push('Critical performance issue - animation may be blocking main thread');
    }

    return recommendations;
  }
}

// A small harness so the test has something to click
function ModalHarness() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button data-testid="open-modal" onClick={() => setIsOpen(true)}>
        Open
      </button>
      <PerformantModal isOpen={isOpen} onClose={() => setIsOpen(false)}>
        Modal content
      </PerformantModal>
    </>
  );
}

// Run this in a real browser. jsdom has no layout, paint, or compositor—its
// requestAnimationFrame is just a timer—so a frame rate measured there says
// nothing about how the animation actually performs.
describe('Animation Performance', () => {
  const tester = new AnimationTester();

  it('should stay above 45fps during the modal animation', async () => {
    const results = await tester.testAnimationPerformance(
      ModalHarness,
      {},
      () => {
        // Trigger modal open
        document.querySelector<HTMLButtonElement>('[data-testid="open-modal"]')?.click();
      },
      500, // 500ms animation
    );

    expect(results.averageFPS).toBeGreaterThan(45);
    expect(results.frameDrops).toBeLessThan(5);
    expect(results.grade).not.toBe('F');
  });
});
```
