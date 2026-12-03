---
title: React Compiler Migration Guide
description: >-
  Complete guide to adopting the React Compiler. Migrate from manual
  optimizations, handle edge cases, and measure improvements.
---

The React Compiler fundamentally changes how we think about performance optimization in React. Instead of manually placing `useMemo`, `useCallback`, and `React.memo` throughout your codebase, the compiler automatically optimizes your components at build time. It's not magic—it's sophisticated static analysis that understands React's rendering model and applies optimizations where they actually matter.

But migration isn't just "turn it on and delete all your memoization." The compiler works best when your code follows certain patterns, and there are edge cases where manual optimization is still necessary. This guide walks you through the complete migration process: preparation, enabling the compiler, handling incompatibilities, measuring improvements, and knowing when to keep your manual optimizations.

## Understanding the React Compiler

The React Compiler analyzes your components during build time and automatically inserts optimizations. It's like having an expert React performance engineer review every component and apply the perfect optimizations.

```tsx
// What you write
function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const discountedPrice = product.price * (1 - product.discount);

  const handleClick = () => {
    onAddToCart(product.id);
  };

  return (
    <div className="product-card">
      <h3>{product.name}</h3>
      <p>${discountedPrice.toFixed(2)}</p>
      <button onClick={handleClick}>Add to Cart</button>
    </div>
  );
}

// What the compiler generates (conceptually)
function ProductCard({ product, onAddToCart }: ProductCardProps) {
  const discountedPrice = useMemo(
    () => product.price * (1 - product.discount),
    [product.price, product.discount],
  );

  const handleClick = useCallback(() => {
    onAddToCart(product.id);
  }, [onAddToCart, product.id]);

  return useMemo(
    () => (
      <div className="product-card">
        <h3>{product.name}</h3>
        <p>${discountedPrice.toFixed(2)}</p>
        <button onClick={handleClick}>Add to Cart</button>
      </div>
    ),
    [product.name, discountedPrice, handleClick],
  );
}
```

The compiler memoizes values and JSX based on the inputs they read. It works from static analysis of your code—it doesn't profile your app or weigh how often a value changes.

> [!TIP]
> The React Compiler is opt-in. It's a separate build plugin—not part of React 19 itself—that works with React 17 and up, and you need to explicitly enable it in your build configuration. It's designed to be incrementally adoptable—you can enable it for specific components or entire directories.

## Pre-Migration Assessment

Before enabling the compiler, assess your current codebase to understand what optimizations you have and which ones might conflict:

### Audit Existing Optimizations

```bash
# Find all manual memoization in your codebase (ripgrep's `ts` type covers .ts and .tsx)
rg "useMemo|useCallback|React\.memo" --type ts -n

# Find components with optimization patterns
rg "memo\(|React\.memo|React\.forwardRef" --type ts -A 5 -B 5

# Look for potential compiler conflicts
rg "useEffect.*\[\]|useState.*function" --type ts
```

```tsx
// audit-optimizations.ts - Script to analyze your current optimizations
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';

interface OptimizationAnalysis {
  file: string;
  optimizations: {
    useMemo: number;
    useCallback: number;
    reactMemo: number;
    forwardRef: number;
  };
  potentialIssues: string[];
}

class OptimizationAuditor {
  analyze(sourceDir: string): OptimizationAnalysis[] {
    const results: OptimizationAnalysis[] = [];

    this.walkDirectory(sourceDir, (filePath) => {
      if (filePath.match(/\.(tsx?|jsx?)$/)) {
        const analysis = this.analyzeFile(filePath);
        if (this.hasOptimizations(analysis) || analysis.potentialIssues.length > 0) {
          results.push(analysis);
        }
      }
    });

    return results;
  }

  private analyzeFile(filePath: string): OptimizationAnalysis {
    const source = fs.readFileSync(filePath, 'utf8');
    const analysis: OptimizationAnalysis = {
      file: filePath,
      optimizations: {
        useMemo: 0,
        useCallback: 0,
        reactMemo: 0,
        forwardRef: 0,
      },
      potentialIssues: [],
    };

    try {
      const ast = parse(source, {
        sourceType: 'module',
        plugins: ['typescript', 'jsx'],
      });

      traverse(ast, {
        CallExpression: (path) => {
          const callee = path.node.callee;

          if (callee.type === 'Identifier') {
            switch (callee.name) {
              case 'useMemo':
                analysis.optimizations.useMemo++;
                break;
              case 'useCallback':
                analysis.optimizations.useCallback++;
                break;
            }
          }

          if (callee.type === 'MemberExpression') {
            if (
              callee.object.type === 'Identifier' &&
              callee.object.name === 'React' &&
              callee.property.type === 'Identifier'
            ) {
              switch (callee.property.name) {
                case 'memo':
                  analysis.optimizations.reactMemo++;
                  break;
                case 'forwardRef':
                  analysis.optimizations.forwardRef++;
                  break;
              }
            }
          }
        },

        // Look for potential issues
        VariableDeclarator: (path) => {
          if (
            path.node.init?.type === 'ArrowFunctionExpression' &&
            path.parentPath.isVariableDeclaration() &&
            path.parentPath.node.declarations.length === 1
          ) {
            analysis.potentialIssues.push(
              `Potential inline function that could be optimized: line ${path.node.loc?.start.line}`,
            );
          }
        },
      });
    } catch (error) {
      analysis.potentialIssues.push(`Parse error: ${error.message}`);
    }

    return analysis;
  }

  private hasOptimizations(analysis: OptimizationAnalysis): boolean {
    const { optimizations } = analysis;
    return Object.values(optimizations).some((count) => count > 0);
  }

  private walkDirectory(dir: string, callback: (filePath: string) => void) {
    const entries = fs.readdirSync(dir);

    for (const entry of entries) {
      const fullPath = path.join(dir, entry);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory() && !entry.startsWith('.') && entry !== 'node_modules') {
        this.walkDirectory(fullPath, callback);
      } else if (stat.isFile()) {
        callback(fullPath);
      }
    }
  }

  generateReport(results: OptimizationAnalysis[]): string {
    const totalFiles = results.length;
    const totalOptimizations = results.reduce(
      (sum, r) => sum + Object.values(r.optimizations).reduce((s, count) => s + count, 0),
      0,
    );

    let report = `# React Optimization Audit\n\n`;
    report += `**Total files with optimizations:** ${totalFiles}\n`;
    report += `**Total optimization calls:** ${totalOptimizations}\n\n`;

    // Summary by optimization type
    const summary = results.reduce(
      (acc, result) => {
        acc.useMemo += result.optimizations.useMemo;
        acc.useCallback += result.optimizations.useCallback;
        acc.reactMemo += result.optimizations.reactMemo;
        acc.forwardRef += result.optimizations.forwardRef;
        return acc;
      },
      { useMemo: 0, useCallback: 0, reactMemo: 0, forwardRef: 0 },
    );

    report += `## Optimization Summary\n`;
    report += `- useMemo: ${summary.useMemo}\n`;
    report += `- useCallback: ${summary.useCallback}\n`;
    report += `- React.memo: ${summary.reactMemo}\n`;
    report += `- React.forwardRef: ${summary.forwardRef}\n\n`;

    // Top optimized files
    const topFiles = results
      .map((r) => ({
        ...r,
        total: Object.values(r.optimizations).reduce((sum, count) => sum + count, 0),
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    report += `## Most Optimized Files\n`;
    topFiles.forEach((file) => {
      report += `- **${file.file}**: ${file.total} optimizations\n`;
    });

    return report;
  }
}

// Usage
const auditor = new OptimizationAuditor();
const results = auditor.analyze('./src');
const report = auditor.generateReport(results);

console.log(report);
fs.writeFileSync('optimization-audit.md', report);
```

## Installation and Basic Setup

### Installing the React Compiler

```bash
# Install the React Compiler, pinned to an exact version
npm install --save-dev --save-exact babel-plugin-react-compiler@latest

# Or with yarn
yarn add --dev --exact babel-plugin-react-compiler@latest
```

On React 19, that's all you need. On React 17 or 18, also install the runtime package as a regular dependency and tell the compiler which version you're on with the `target` option:

```bash
npm install react-compiler-runtime@latest
```

The compiler's diagnostics also ship as lint rules in `eslint-plugin-react-hooks@latest`. They don't need the compiler installed, so turn them on first—a violation means the compiler will skip that component.

### Babel Configuration

```javascript
// babel.config.js
module.exports = {
  presets: ['@babel/preset-env', '@babel/preset-react', '@babel/preset-typescript'],
  plugins: [
    // The compiler must run first in the plugin pipeline
    [
      'babel-plugin-react-compiler',
      {
        // Start with annotation mode for a safer migration:
        // only functions marked with 'use memo' get compiled
        compilationMode: 'annotation',

        // Only needed below React 19
        // target: '18',
      },
    ],
    // ... other plugins
  ],
};
```

Leave the options off entirely and you get the default `infer` mode, which compiles every component and hook it recognizes.

To roll out by directory instead, use Babel's own `overrides` to apply the plugin to part of your codebase:

```javascript
// babel.config.js
module.exports = {
  presets: ['@babel/preset-env', '@babel/preset-react', '@babel/preset-typescript'],
  overrides: [
    {
      // Compile these directories; everything else is left alone
      test: ['./src/components/**', './src/pages/**'],
      plugins: ['babel-plugin-react-compiler'],
    },
  ],
};
```

### Webpack Configuration

If webpack already runs Babel through `babel-loader`, the `babel.config.js` above is all you need. If it doesn't (say you transpile with SWC), there's a community loader, `react-compiler-webpack`, that the React docs point to:

```javascript
// webpack.config.js
const { defineReactCompilerLoaderOption, reactCompilerLoader } = require('react-compiler-webpack');

module.exports = {
  module: {
    rules: [
      {
        test: /\.[mc]?[jt]sx?$/i,
        exclude: /node_modules/,
        use: [
          // Your existing JSX/TypeScript loader goes first in this array
          { loader: 'swc-loader' },
          {
            loader: reactCompilerLoader,
            options: defineReactCompilerLoaderOption({
              // React Compiler options go here
              compilationMode: 'annotation',
            }),
          },
        ],
      },
    ],
  },

  // Source maps for debugging compiled code
  devtool: process.env.NODE_ENV === 'development' ? 'eval-source-map' : 'source-map',
};
```

## Incremental Migration Strategy

### Phase 1: Leaf Components (Low Risk)

Start with simple, leaf components that don't have complex dependencies:

```tsx
// ✅ Good candidates for early migration
// Simple components with clear props
'use memo'; // Opts every function in this file into compilation (annotation mode)

function Button({ children, variant, onClick }: ButtonProps) {
  return (
    <button className={`btn btn-${variant}`} onClick={onClick}>
      {children}
    </button>
  );
}

function UserAvatar({ user, size = 'medium' }: UserAvatarProps) {
  const sizeClass = size === 'small' ? 'w-8 h-8' : size === 'large' ? 'w-16 h-16' : 'w-12 h-12';

  return (
    <img src={user.avatar} alt={`${user.name} avatar`} className={`rounded-full ${sizeClass}`} />
  );
}

// Card component with simple logic
function ProductCard({ product }: ProductCardProps) {
  const discountedPrice = product.price * (1 - product.discount);
  const hasDiscount = product.discount > 0;

  return (
    <div className="product-card">
      <img src={product.image} alt={product.name} />
      <h3>{product.name}</h3>
      <div className="price">
        <span className={hasDiscount ? 'line-through' : ''}>${product.price}</span>
        {hasDiscount && <span className="discount-price">${discountedPrice.toFixed(2)}</span>}
      </div>
    </div>
  );
}
```

### Phase 2: Container Components (Medium Risk)

After validating the compiler works with leaf components, move to container components:

```tsx
// Container component with state management
'use memo';

function UserList({ users, onUserSelect }: UserListProps) {
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Compiler will automatically memoize this filtering
  const filteredUsers = users.filter((user) =>
    user.name.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  // Compiler will automatically memoize this handler
  const handleUserClick = (userId: string) => {
    setSelectedUser(userId);
    onUserSelect(userId);
  };

  return (
    <div className="user-list">
      <SearchInput value={searchQuery} onChange={setSearchQuery} />

      <div className="users">
        {filteredUsers.map((user) => (
          <UserCard
            key={user.id}
            user={user}
            isSelected={selectedUser === user.id}
            onClick={() => handleUserClick(user.id)}
          />
        ))}
      </div>
    </div>
  );
}
```

### Phase 3: Complex Components (Higher Risk)

Finally, migrate complex components with effects, refs, and advanced patterns:

```tsx
// Complex component with effects and refs
'use memo';

function DataTable({ data, columns, onSort, onFilter }: DataTableProps) {
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);
  const [filterConfig, setFilterConfig] = useState<FilterConfig>({});
  const [virtualizer, setVirtualizer] = useState<VirtualizerAPI | null>(null);

  const tableRef = useRef<HTMLTableElement>(null);
  const headerRef = useRef<HTMLTableSectionElement>(null);

  // Complex data processing - compiler will optimize automatically
  const processedData = data
    .filter((row) => {
      return Object.entries(filterConfig).every(([column, filter]) => {
        const value = row[column];
        return filter.type === 'contains'
          ? value.toString().toLowerCase().includes(filter.value.toLowerCase())
          : value === filter.value;
      });
    })
    .sort((a, b) => {
      if (!sortConfig) return 0;

      const aValue = a[sortConfig.column];
      const bValue = b[sortConfig.column];

      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

  // Effect for virtualization setup
  useEffect(() => {
    if (tableRef.current && processedData.length > 100) {
      const virtualizer = new VirtualizerAPI({
        container: tableRef.current,
        itemCount: processedData.length,
        itemHeight: 48,
      });

      setVirtualizer(virtualizer);

      return () => virtualizer.cleanup();
    }
  }, [processedData.length]);

  // Complex event handlers - compiler will memoize appropriately
  const handleSort = (column: string) => {
    setSortConfig((prevSort) => ({
      column,
      direction: prevSort?.column === column && prevSort.direction === 'asc' ? 'desc' : 'asc',
    }));
    onSort?.(column);
  };

  const handleFilter = (column: string, filter: FilterValue) => {
    setFilterConfig((prev) => ({
      ...prev,
      [column]: filter,
    }));
    onFilter?.(column, filter);
  };

  return (
    <div className="data-table-container">
      <table ref={tableRef} className="data-table">
        <thead ref={headerRef}>
          <tr>
            {columns.map((column) => (
              <TableHeader
                key={column.id}
                column={column}
                sortConfig={sortConfig}
                onSort={handleSort}
                onFilter={handleFilter}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {virtualizer ? (
            <VirtualizedTableBody
              data={processedData}
              columns={columns}
              virtualizer={virtualizer}
            />
          ) : (
            processedData.map((row) => <TableRow key={row.id} data={row} columns={columns} />)
          )}
        </tbody>
      </table>
    </div>
  );
}
```

## Handling Compiler Incompatibilities

### Common Issues and Solutions

```tsx
// ❌ Issue: Dynamic hook usage (violates Rules of Hooks)
function ProblematicComponent({ condition }: { condition: boolean }) {
  if (condition) {
    const value = useState(0); // ❌ Conditional hook usage
  }

  return <div>Content</div>;
}

// ✅ Solution: Move hooks to top level
function FixedComponent({ condition }: { condition: boolean }) {
  const [value, setValue] = useState(0);

  if (!condition) {
    return <div>No content</div>;
  }

  return <div>Content with value: {value}</div>;
}

// ❌ Issue: Mutating props or context values
function ProblematicComponent({ config }: { config: Config }) {
  config.lastAccessed = Date.now(); // ❌ Mutating props

  return <div>{config.name}</div>;
}

// ✅ Solution: Leave props alone and record the access in an effect
function FixedComponent({
  config,
  onAccess,
}: {
  config: Config;
  onAccess: (accessedAt: number) => void;
}) {
  useEffect(() => {
    onAccess(Date.now());
  }, [onAccess]);

  return <div>{config.name}</div>;
}

// ❌ Issue: Side effects in render
function ProblematicComponent({ items }: { items: Item[] }) {
  // ❌ Side effect during render
  items.forEach((item) => {
    localStorage.setItem(`item-${item.id}`, JSON.stringify(item));
  });

  return <div>{items.length} items</div>;
}

// ✅ Solution: Move side effects to useEffect
function FixedComponent({ items }: { items: Item[] }) {
  useEffect(() => {
    items.forEach((item) => {
      localStorage.setItem(`item-${item.id}`, JSON.stringify(item));
    });
  }, [items]);

  return <div>{items.length} items</div>;
}
```

### Compiler Escape Hatches

Sometimes you need to disable the compiler for specific components:

```tsx
// Disable compiler for specific component
function LegacyComponent({ data }: LegacyProps) {
  'use no memo'; // TODO: Remove once the legacy library integration is fixed

  // This component won't be optimized by the compiler
  // Useful as a temporary fence around a component that misbehaves when compiled

  const containerRef = useRef<HTMLDivElement>(null);
  const legacyLibRef = useRef<LegacyLibAPI | null>(null);

  useEffect(() => {
    // Complex imperative setup that the compiler might not understand
    legacyLibRef.current = new LegacyLibAPI({
      container: containerRef.current,
      options: {
        // Complex configuration
      },
    });

    return () => {
      legacyLibRef.current?.destroy();
    };
  }, []);

  return <div ref={containerRef} />;
}

// Explicit control with useMemo
function ComplexComponent({ data }: ComplexProps) {
  // useMemo and useCallback still work alongside the compiler—they're the
  // escape hatch when you want to spell out exactly what gets memoized
  const expensiveResult = useMemo(() => {
    return performHeavyComputation(data);
  }, [data]);

  // Regular logic that compiler can optimize automatically
  const filteredData = data.filter((item) => item.active);

  return (
    <div>
      <ExpensiveVisualization data={expensiveResult} />
      <DataList items={filteredData} />
    </div>
  );
}
```

### Creating Compiler-Friendly APIs

Design your APIs to work well with the compiler:

```tsx
// ✅ Compiler-friendly API design
interface APIDesign {
  // Prefer simple props over complex objects
  userId: string;
  userName: string;
  userEmail: string;
}

// Instead of:
interface ComplexAPIDesign {
  user: {
    id: string;
    profile: {
      name: string;
      contact: {
        email: string;
      };
    };
  };
}

// ✅ Compiler-friendly custom hooks
function useOptimizedSearch(items: Item[], searchTerm: string) {
  // Simple dependencies that the compiler can track
  const filteredItems = items.filter((item) =>
    item.name.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const sortedItems = filteredItems.sort((a, b) => a.name.localeCompare(b.name));

  return sortedItems;
}
```

## Performance Measurement and Validation

### Before/After Comparison

```tsx
// performance-comparison.tsx - Script to measure compiler impact
import { Profiler } from 'react';
import { render } from '@testing-library/react';

interface PerformanceMetrics {
  renderTime: number;
  bundleSize: number;
  memoryUsage: number;
}

class CompilerPerformanceValidator {
  async measureComponent(
    Component: React.ComponentType<any>,
    props: any,
    iterations: number = 100,
  ): Promise<PerformanceMetrics> {
    const renderTimes: number[] = [];

    // React reports how long each committed render of this subtree took.
    // (Profiler is disabled in production builds by default.)
    const handleRender = (id: string, phase: string, actualDuration: number) => {
      if (phase === 'update') renderTimes.push(actualDuration);
    };

    const tree = () => (
      <Profiler id="measured" onRender={handleRender}>
        <Component {...props} />
      </Profiler>
    );

    const { rerender, unmount } = render(tree());

    // Each rerender is its own committed update with the same props
    for (let i = 0; i < iterations; i++) {
      rerender(tree());
    }

    unmount();

    return {
      renderTime: renderTimes.reduce((sum, time) => sum + time, 0) / renderTimes.length,
      bundleSize: await this.getBundleSize(),
      memoryUsage: this.getMemoryUsage(),
    };
  }

  async compareVersions(
    OriginalComponent: React.ComponentType<any>,
    OptimizedComponent: React.ComponentType<any>,
    props: any,
  ) {
    console.log('🔄 Measuring original component...');
    const originalMetrics = await this.measureComponent(OriginalComponent, props);

    console.log('⚡ Measuring compiler-optimized component...');
    const optimizedMetrics = await this.measureComponent(OptimizedComponent, props);

    const improvement = {
      renderTime:
        ((originalMetrics.renderTime - optimizedMetrics.renderTime) / originalMetrics.renderTime) *
        100,
      bundleSize:
        ((originalMetrics.bundleSize - optimizedMetrics.bundleSize) / originalMetrics.bundleSize) *
        100,
      memoryUsage:
        ((originalMetrics.memoryUsage - optimizedMetrics.memoryUsage) /
          originalMetrics.memoryUsage) *
        100,
    };

    return {
      original: originalMetrics,
      optimized: optimizedMetrics,
      improvement,
    };
  }

  generateReport(comparison: any): string {
    const { original, optimized, improvement } = comparison;

    return `
# React Compiler Performance Report

## Metrics Comparison

| Metric | Original | Optimized | Improvement |
|--------|----------|-----------|-------------|
| Render Time | ${original.renderTime.toFixed(2)}ms | ${optimized.renderTime.toFixed(2)}ms | ${improvement.renderTime.toFixed(1)}% |
| Bundle Size | ${(original.bundleSize / 1024).toFixed(1)}KB | ${(optimized.bundleSize / 1024).toFixed(1)}KB | ${improvement.bundleSize.toFixed(1)}% |
| Memory Usage | ${(original.memoryUsage / 1024 / 1024).toFixed(1)}MB | ${(optimized.memoryUsage / 1024 / 1024).toFixed(1)}MB | ${improvement.memoryUsage.toFixed(1)}% |

## Key Insights

${improvement.renderTime > 10 ? '✅ Significant render time improvement' : '⚠️ Minimal render time impact'}
${improvement.bundleSize > 0 ? '✅ Bundle size reduced' : '⚠️ Bundle size increased (compiler overhead)'}

## Recommendations

${this.generateRecommendations(improvement)}
`;
  }

  private generateRecommendations(improvement: any): string {
    const recommendations = [];

    if (improvement.renderTime > 20) {
      recommendations.push(
        '🚀 Excellent render performance improvement - keep the compiler enabled',
      );
    } else if (improvement.renderTime < 0) {
      recommendations.push('⚠️ Performance regression detected - review compiler configuration');
    }

    if (improvement.bundleSize < -10) {
      recommendations.push(
        '📦 Bundle size increased significantly - consider selective optimization',
      );
    }

    return recommendations.join('\n');
  }
}
```

## Gradual Optimization Removal

### Strategy for Removing Manual Optimizations

> [!WARNING]
> You don't have to remove anything. For existing code, the React team recommends either leaving your manual memoization in place or testing carefully before you remove it—removing it can change what the compiler produces.

```tsx
// migration-helper.ts - Tools to help remove manual optimizations
class OptimizationRemovalHelper {
  /**
   * Automatically remove redundant optimizations from compiled components
   */
  removeRedundantOptimizations(source: string): string {
    // This would be implemented as a codemod
    let result = source;

    // Remove unnecessary useMemo for simple computations
    result = result.replace(
      /const\s+(\w+)\s*=\s*useMemo\(\s*\(\)\s*=>\s*([^,{]+),\s*\[([^\]]*)\]\s*\)/g,
      'const $1 = $2',
    );

    // Remove unnecessary useCallback for simple functions
    result = result.replace(
      /const\s+(\w+)\s*=\s*useCallback\(\s*\(([^)]*)\)\s*=>\s*\{([^}]+)\},\s*\[[^\]]*\]\s*\)/g,
      'const $1 = ($2) => {$3}',
    );

    return result;
  }

  /**
   * Generate a report of optimizations that can be safely removed
   */
  identifyRedundantOptimizations(componentPath: string): {
    canRemove: Array<{ line: number; type: string; reason: string }>;
    shouldKeep: Array<{ line: number; type: string; reason: string }>;
  } {
    // Analyze component and identify redundant optimizations
    // This would integrate with the compiler's analysis

    return {
      canRemove: [
        {
          line: 15,
          type: 'useMemo',
          reason: 'Simple computation automatically optimized by compiler',
        },
        {
          line: 23,
          type: 'useCallback',
          reason: 'Function reference automatically stabilized by compiler',
        },
      ],
      shouldKeep: [
        {
          line: 8,
          type: 'React.memo',
          reason: 'Custom equality check cannot be inferred by compiler',
        },
      ],
    };
  }
}

// Example codemod for removing redundant optimizations
function createOptimizationRemovalCodemod() {
  return {
    name: 'remove-redundant-optimizations',
    transform: (fileInfo: any, api: any) => {
      const j = api.jscodeshift;
      const source = j(fileInfo.source);

      // Remove simple useMemo calls
      source
        .find(j.CallExpression, {
          callee: { name: 'useMemo' },
        })
        .filter((path) => {
          // Only remove simple computations
          const callback = path.value.arguments[0];
          return (
            callback &&
            callback.type === 'ArrowFunctionExpression' &&
            callback.body.type !== 'BlockStatement' // Simple expression
          );
        })
        .replaceWith((path) => {
          const callback = path.value.arguments[0];
          return callback.body;
        });

      // Remove simple useCallback calls
      source
        .find(j.CallExpression, {
          callee: { name: 'useCallback' },
        })
        .filter((path) => {
          // Only remove callbacks without complex logic
          const callback = path.value.arguments[0];
          return (
            callback &&
            callback.type === 'ArrowFunctionExpression' &&
            (!callback.body.body || callback.body.body.length <= 2)
          );
        })
        .replaceWith((path) => {
          const callback = path.value.arguments[0];
          return callback;
        });

      return source.toSource();
    },
  };
}
```

## Advanced Compiler Configuration

### Options by Environment

The compiler has a small set of options, and most apps don't need any of them. These are the ones worth knowing about:

```javascript
// babel.config.js
const isDevelopment = process.env.NODE_ENV === 'development';

const ReactCompilerConfig = {
  // Which functions get compiled: 'infer' (default), 'annotation', 'syntax', or 'all'
  compilationMode: 'infer',

  // Your React major version: '19' (default), '18', or '17'.
  // 17 and 18 also need the react-compiler-runtime package.
  target: '19',

  // 'none' (default) skips anything the compiler can't handle and keeps building.
  // Stricter values fail the build, which is only useful while debugging.
  panicThreshold: isDevelopment ? 'critical_errors' : 'none',

  // Report what was skipped, and why, while you're developing
  logger: isDevelopment
    ? {
        logEvent(filename, event) {
          if (event.kind === 'CompileError') {
            console.error(`Skipped ${filename}: ${event.detail.reason}`);
          }
        },
      }
    : null,

  // Optional: ship both versions of each function behind a runtime feature flag.
  // The named module must export a function that returns a boolean.
  // gating: { source: './src/utils/feature-flags', importSpecifierName: 'shouldUseCompiler' },
};

module.exports = {
  plugins: [['babel-plugin-react-compiler', ReactCompilerConfig]],
};
```

## Troubleshooting Common Issues

### Debugging Compiled Components

To see what the compiler actually optimized, look for the "Memo ✨" badge next to a component in React DevTools, or use the `logger` option above. These helpers cover what those don't:

```tsx
// Development utilities for debugging compiled components
function createCompilerDebugTools() {
  if (process.env.NODE_ENV !== 'development') {
    return {};
  }

  return {
    // Detect when memoization breaks
    detectMemoizationBreaks: (componentName: string) => {
      let renderCount = 0;

      return {
        onRender: () => {
          renderCount++;
          if (renderCount > 2) {
            console.warn(
              `⚠️ ${componentName} rendered ${renderCount} times - memoization may be broken`,
            );
          }
        },
        reset: () => {
          renderCount = 0;
        },
      };
    },

    // Compare compiled vs uncompiled performance
    comparePerformance: async (
      CompiledComponent: React.ComponentType<any>,
      UncompiledComponent: React.ComponentType<any>,
      props: any,
    ) => {
      const results = await new CompilerPerformanceValidator().compareVersions(
        UncompiledComponent,
        CompiledComponent,
        props,
      );

      console.table({
        'Render Time': {
          'Before (ms)': results.original.renderTime.toFixed(2),
          'After (ms)': results.optimized.renderTime.toFixed(2),
          Improvement: `${results.improvement.renderTime.toFixed(1)}%`,
        },
      });
    },
  };
}

// Usage in development
if (process.env.NODE_ENV === 'development') {
  const debugTools = createCompilerDebugTools();

  // Enable for specific components
  window.debugCompiler = debugTools;
}
```
