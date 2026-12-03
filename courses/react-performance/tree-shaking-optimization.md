---
title: Tree Shaking Optimization
description: >-
  Master dead code elimination through advanced tree shaking. Eliminate unused
  imports, optimize side effects, and shrink bundles.
---

Tree shaking is the process of eliminating dead code from your bundle—code that's imported but never actually used. In theory, it sounds simple: if you import a function but never call it, don't include it in the final bundle. In practice, JavaScript's dynamic nature, CommonJS modules, and side effects make tree shaking a complex optimization that requires understanding how bundlers analyze your code dependencies.

The stakes are high: a single poorly optimized library import can bloat your bundle by hundreds of kilobytes. Import the entire Lodash library when you only need `debounce`? That's 70KB of unused code. Look icons up by name on a namespace import when you only use five? Every icon in the set ships. Master tree shaking, and you'll ship only the code your users actually need.

## How Tree Shaking Works

Tree shaking relies on static analysis of ES6 modules. Bundlers like Webpack, Rollup, and Vite analyze your import/export statements to build a dependency graph, then eliminate any exports that aren't imported anywhere.

```tsx
// utils.ts - Library with multiple exports
export const add = (a: number, b: number) => a + b;
export const subtract = (a: number, b: number) => a - b;
export const multiply = (a: number, b: number) => a * b;
export const divide = (a: number, b: number) => a / b;

// Also includes a large utility (pretend this is 50KB)
export const heavyFunction = () => {
  // Lots of code here...
  return 'heavy computation result';
};

// main.ts - App only uses one function
import { add } from './utils';

console.log(add(2, 3));

// Result: Only `add` function is included in bundle
// The heavy function and other math operations are eliminated
```

Tree shaking works because ES6 modules have **static structure**—imports and exports can be determined at compile time without executing the code.

### The Static Analysis Process

```tsx
// Bundler analysis process:

// 1. Parse all modules and build dependency graph
const dependencyGraph = {
  'main.js': ['utils.js::add'],
  'utils.js': [], // No imports
};

// 2. Mark all reachable exports
const reachableExports = new Set([
  'main.js::default', // Entry point
  'utils.js::add', // Used by main.js
]);

// 3. Eliminate unreachable exports
const eliminatedExports = [
  'utils.js::subtract',
  'utils.js::multiply',
  'utils.js::divide',
  'utils.js::heavyFunction',
];
```

> [!TIP]
> Tree shaking works best with ES6 modules (import/export). CommonJS modules (require/module.exports) are much harder to analyze statically, so bundlers usually keep the whole module—webpack 5 can prune some simple patterns, but don't count on it.

## Common Tree Shaking Failures

### Problem 1: Modules with Side Effects

```tsx
// ❌ This module does work just by being imported
// some-library/index.js
import './polyfills'; // Patches globals
window.someLibrary = { version: '1.0.0' }; // Runs at import time

export function specificFunction() {}
export function otherFunction() {}

// main.ts
import { specificFunction } from 'some-library';

// The unused otherFunction can still be dropped, but the bundler has to keep
// the module's top-level code (and everything it imports), because running it
// might matter. Without a "sideEffects" declaration in the package's
// package.json, the bundler has to work that out statement by statement.

// ✅ Better: a library whose modules only export things, and says so
// some-library/package.json
// { "sideEffects": false }

// ✅ And if you do need a side effect, import that file explicitly
import 'some-library/styles.css'; // Specific side effect
import { specificFunction } from 'some-library';
```

### Problem 2: Barrel Files

```tsx
// ❌ Barrel files can pull in more than you asked for
// components/index.ts
export { default as Button } from './Button';
export { default as Input } from './Input';
export { default as Modal } from './Modal';
export { default as DataTable } from './DataTable'; // Large component

// main.ts
import { Button } from './components'; // Might import everything!

// Importing from the barrel evaluates index.ts, which imports every module it
// re-exports. The bundler can only skip DataTable if it knows that module has
// no side effects. Whether the re-exports are default or named makes no difference.

// ✅ Better: Direct imports
import Button from './components/Button';

// ✅ Or keep the barrel and declare which files have side effects, so the
// bundler knows everything else is safe to skip
// package.json
// { "sideEffects": ["*.css"] }
```

### Problem 3: Class Instantiation

```tsx
// ❌ Class instantiation can pull in entire classes
import { UtilityClass } from 'big-library';

const instance = new UtilityClass(); // Entire class included

// ✅ Better: Functional approach when possible
import { utilityFunction } from 'big-library';

const result = utilityFunction(); // Only the function included
```

## Optimizing Third-Party Library Imports

### Lodash Optimization

```tsx
// ❌ Imports entire Lodash library (~70KB)
import _ from 'lodash';
import * as _ from 'lodash';

const debouncedFn = _.debounce(myFunction, 300);

// ✅ Import specific functions
import debounce from 'lodash/debounce';
import throttle from 'lodash/throttle';

const debouncedFn = debounce(myFunction, 300);

// ✅ Even better: Use lodash-es for better tree shaking
import { debounce, throttle } from 'lodash-es';

// ✅ Best: Consider alternatives that are tree-shake friendly
import { debounce } from 'es-toolkit'; // Modern, smaller alternative
```

### Material-UI / MUI Optimization

```tsx
// ⚠️ Barrel imports: fine for production size (modern bundlers tree-shake
// them), but slower dev startup and rebuilds because the whole barrel loads
import { Button, TextField, Dialog } from '@mui/material';

// ✅ Path imports skip the barrel entirely
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Dialog from '@mui/material/Dialog';

// ✅ Icons: the barrel is far bigger here, so the dev-time cost is too
// Instead of:
import { Home, Settings, Person } from '@mui/icons-material';

// Use individual imports:
import HomeIcon from '@mui/icons-material/Home';
import SettingsIcon from '@mui/icons-material/Settings';
import PersonIcon from '@mui/icons-material/Person';
```

> [!NOTE]
> MUI's own guidance is that production bundles are already tree-shaken—the reason to prefer path imports is development speed. Next.js 13.5+ rewrites barrel imports for you through its `optimizePackageImports` option.

### React Icons Optimization

```tsx
// ❌ Bad: A namespace import with a computed lookup keeps every icon in the set
import * as FaIcons from 'react-icons/fa';

const IconComponent = FaIcons[iconName];

// ✅ Good: Static named imports from the specific icon set
import { FaHome } from 'react-icons/fa';
import { MdSettings } from 'react-icons/md';
```

Resist the urge to lazy-load individual icons with `lazy(() => import('react-icons/fa').then((icons) => ({ default: icons.FaHome })))`. Whether the bundler can trim that chunk down to one icon depends on the bundler and version (recent Rollup can, and webpack needs a `webpackExports` hint), and when it can't, you ship the entire icon set. Either way you've added a Suspense boundary and a network round trip for a single tiny icon. A static named import is smaller and simpler.

## Advanced Tree Shaking Configuration

### Webpack Optimization

```javascript
// webpack.config.js
module.exports = {
  mode: 'production',

  optimization: {
    // These two are already on in production mode—shown here for clarity

    // Work out which exports of each module are actually used
    usedExports: true,

    // Honor the "sideEffects" field in package.json (and in module rules) so
    // whole unused modules can be skipped. The list of files that _do_ have
    // side effects lives in package.json, not here.
    sideEffects: true,

    // Advanced tree shaking options
    innerGraph: true, // Analyze dependencies within modules
    providedExports: true, // Track what each module exports

    // Minification that removes dead code
    minimize: true,
    minimizer: [
      new TerserPlugin({
        terserOptions: {
          compress: {
            drop_console: true, // Remove console.log statements
            drop_debugger: true, // Remove debugger statements
            pure_funcs: ['console.log', 'console.info', 'console.debug', 'console.warn'],
          },
        },
      }),
    ],
  },

  module: {
    rules: [
      {
        test: /\.[jt]sx?$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: [
              [
                '@babel/preset-env',
                {
                  modules: false, // Keep ES6 modules for tree shaking
                  useBuiltIns: 'usage',
                  corejs: 3,
                },
              ],
              '@babel/preset-react',
              '@babel/preset-typescript',
            ],
          },
        },
      },
    ],
  },

  resolve: {
    // Prefer module field for better tree shaking
    mainFields: ['module', 'browser', 'main'],
  },
};
```

### Package.json Side Effects Declaration

```json
// Your app: list the files that are imported only for their side effects
{
  "name": "my-react-app",
  "sideEffects": [
    "*.css",
    "*.scss",
    "./src/polyfills.js",
    "./src/registerServiceWorker.js"
  ]
}

// For libraries you publish:
{
  "name": "my-utility-library",
  "main": "lib/index.js",
  "module": "es/index.js", // ES6 modules for better tree shaking
  "sideEffects": [
    "./src/setupGlobals.js",
    "*.css"
  ],

  "exports": {
    ".": {
      "import": "./es/index.js",
      "require": "./lib/index.js"
    },
    "./utils": {
      "import": "./es/utils.js",
      "require": "./lib/utils.js"
    }
  }
}
```

> [!WARNING]
> Be careful with `"sideEffects": false` in an application's own `package.json`. It tells the bundler that _every_ file is safe to drop when its exports go unused—including `import './App.css'` and your polyfills, which exist only for their side effects. Reserve `false` for packages whose modules really do nothing but export.

## Testing Tree Shaking Effectiveness

### Bundle Analysis for Tree Shaking

```tsx
// analyze-tree-shaking.js
const fs = require('fs');
const webpack = require('webpack');
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');

class TreeShakingAnalyzer {
  constructor(webpackConfig) {
    this.config = webpackConfig;
  }

  async analyzeTreeShaking() {
    // Create two builds: one with tree shaking, one without
    const withTreeShaking = { ...this.config };
    const withoutTreeShaking = {
      ...this.config,
      optimization: {
        ...this.config.optimization,
        usedExports: false,
        sideEffects: false, // Stop honoring the "sideEffects" flag
      },
    };

    const [treeShakenStats, fullStats] = await Promise.all([
      this.runBuild(withTreeShaking),
      this.runBuild(withoutTreeShaking),
    ]);

    return this.compareStats(treeShakenStats, fullStats);
  }

  runBuild(config) {
    return new Promise((resolve, reject) => {
      webpack(config, (err, stats) => {
        if (err) reject(err);
        else resolve(stats.toJson());
      });
    });
  }

  compareStats(treeShakenStats, fullStats) {
    const treeShakenSize = this.getTotalSize(treeShakenStats);
    const fullSize = this.getTotalSize(fullStats);
    const savings = fullSize - treeShakenSize;
    const savingsPercent = (savings / fullSize) * 100;

    const moduleComparison = this.compareModules(treeShakenStats.modules, fullStats.modules);

    return {
      summary: {
        originalSize: fullSize,
        treeShakenSize: treeShakenSize,
        savings: savings,
        savingsPercent: savingsPercent,
      },
      moduleComparison,
    };
  }

  getTotalSize(stats) {
    return stats.assets
      .filter((asset) => asset.name.endsWith('.js'))
      .reduce((total, asset) => total + asset.size, 0);
  }

  compareModules(treeShakenModules, fullModules) {
    const eliminated = [];
    const kept = [];

    const treeShakenNames = new Set(treeShakenModules.map((m) => m.name));

    fullModules.forEach((module) => {
      if (treeShakenNames.has(module.name)) {
        kept.push({
          name: module.name,
          size: module.size,
          reasons: module.reasons?.map((r) => r.moduleName) || [],
        });
      } else {
        eliminated.push({
          name: module.name,
          size: module.size,
          potentialSavings: module.size,
        });
      }
    });

    return {
      eliminated: eliminated.sort((a, b) => b.size - a.size),
      kept: kept.sort((a, b) => b.size - a.size),
    };
  }
}

// Usage
async function analyzeTreeShaking() {
  const analyzer = new TreeShakingAnalyzer(require('./webpack.config.js'));
  const analysis = await analyzer.analyzeTreeShaking();

  console.log('🌳 Tree Shaking Analysis Results\n');

  console.log(`📊 Bundle Size Comparison:`);
  console.log(`   Original: ${(analysis.summary.originalSize / 1024).toFixed(1)}KB`);
  console.log(`   Tree-shaken: ${(analysis.summary.treeShakenSize / 1024).toFixed(1)}KB`);
  console.log(
    `   Savings: ${(analysis.summary.savings / 1024).toFixed(1)}KB (${analysis.summary.savingsPercent.toFixed(1)}%)`,
  );

  if (analysis.moduleComparison.eliminated.length > 0) {
    console.log(`\n🗑️ Eliminated modules (${analysis.moduleComparison.eliminated.length}):`);
    analysis.moduleComparison.eliminated.slice(0, 10).forEach((module) => {
      console.log(`   - ${module.name}: ${(module.size / 1024).toFixed(1)}KB saved`);
    });
  }

  console.log(`\n📦 Largest remaining modules:`);
  analysis.moduleComparison.kept.slice(0, 10).forEach((module) => {
    console.log(`   - ${module.name}: ${(module.size / 1024).toFixed(1)}KB`);
  });
}
```

### Runtime Tree Shaking Validation

```tsx
// Development utility to detect unused imports
function detectUnusedImports() {
  if (process.env.NODE_ENV !== 'development') return;

  const importTracker = new Map<
    string,
    {
      imported: Set<string>;
      used: Set<string>;
    }
  >();

  // Track imports (this would be done by a babel plugin in practice)
  window.__TRACK_IMPORT__ = (moduleName: string, importName: string) => {
    if (!importTracker.has(moduleName)) {
      importTracker.set(moduleName, {
        imported: new Set(),
        used: new Set(),
      });
    }
    importTracker.get(moduleName)!.imported.add(importName);
  };

  // Track usage
  window.__TRACK_USAGE__ = (moduleName: string, importName: string) => {
    if (importTracker.has(moduleName)) {
      importTracker.get(moduleName)!.used.add(importName);
    }
  };

  // Report unused imports after page load
  setTimeout(() => {
    console.log('🔍 Unused Import Analysis:');

    importTracker.forEach((data, moduleName) => {
      const unused = Array.from(data.imported).filter((importName) => !data.used.has(importName));

      if (unused.length > 0) {
        console.log(`📦 ${moduleName}:`);
        unused.forEach((importName) => {
          console.log(`   🚫 Unused: ${importName}`);
        });
      }
    });
  }, 5000);
}

// Babel plugin to inject tracking (simplified example)
module.exports = function ({ types: t }) {
  return {
    visitor: {
      ImportDeclaration(path) {
        const moduleName = path.node.source.value;

        path.node.specifiers.forEach((spec) => {
          if (t.isImportSpecifier(spec)) {
            // Track named import
            const trackingCall = t.callExpression(
              t.memberExpression(t.identifier('window'), t.identifier('__TRACK_IMPORT__')),
              [t.stringLiteral(moduleName), t.stringLiteral(spec.imported.name)],
            );
            path.insertAfter(t.expressionStatement(trackingCall));
          }
        });
      },

      // Track when imported functions are actually called
      CallExpression(path) {
        if (t.isIdentifier(path.node.callee)) {
          const functionName = path.node.callee.name;
          // This is simplified - real implementation would track binding origins
        }
      },
    },
  };
};
```

## Library-Specific Optimizations

### Date Libraries

```tsx
// ❌ Moment.js - not tree-shakeable, includes all locales
import moment from 'moment';
const formatted = moment().format('YYYY-MM-DD');

// ✅ date-fns - fully tree-shakeable
import { format } from 'date-fns';
const formatted = format(new Date(), 'yyyy-MM-dd');

// ✅ Day.js - smaller alternative with similar API
import dayjs from 'dayjs';
const formatted = dayjs().format('YYYY-MM-DD');
```

### Icon Libraries

```tsx
// Custom tree-shakeable icon solution
// icons/index.ts
export { ReactComponent as HomeIcon } from './home.svg';
export { ReactComponent as SettingsIcon } from './settings.svg';
export { ReactComponent as UserIcon } from './user.svg';

// ✅ Usage - import icons by name, so the ones you never import are dropped
import { HomeIcon, SettingsIcon } from './icons';

function App() {
  return (
    <div>
      <HomeIcon width={32} height={32} />
      <SettingsIcon width={24} height={24} />
    </div>
  );
}

// ❌ Avoid a name → component registry. A computed lookup on the namespace
// object forces the bundler to keep every icon, whichever names you use.
import * as Icons from './icons';

function Icon({ name }: { name: keyof typeof Icons }) {
  const IconComponent = Icons[name];
  return <IconComponent width={24} height={24} />;
}
```

### Utility Libraries

```tsx
// Create your own tree-shakeable utility library
// utils/index.ts
export { debounce } from './debounce';
export { throttle } from './throttle';
export { deepClone } from './deepClone';
export { formatCurrency } from './formatCurrency';

// utils/debounce.ts
export function debounce<T extends (...args: any[]) => any>(
  func: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let timeout: NodeJS.Timeout;

  return (...args: Parameters<T>) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

// Better than importing large libraries for simple utilities
import { debounce, formatCurrency } from './utils';
```

## Monitoring Tree Shaking in CI/CD

```javascript
// ci/check-tree-shaking.js
const fs = require('fs');
const path = require('path');

class TreeShakingMonitor {
  constructor(thresholds) {
    this.thresholds = thresholds;
  }

  async checkTreeShaking() {
    const stats = this.loadWebpackStats();
    const analysis = this.analyzeBundle(stats);

    const violations = this.checkViolations(analysis);

    if (violations.length > 0) {
      console.error('❌ Tree shaking violations found:');
      violations.forEach((violation) => console.error(`  ${violation}`));
      process.exit(1);
    }

    console.log('✅ Tree shaking optimization checks passed');
    this.generateReport(analysis);
  }

  loadWebpackStats() {
    return JSON.parse(fs.readFileSync('dist/stats.json', 'utf8'));
  }

  analyzeBundle(stats) {
    const analysis = {
      totalSize: 0,
      modules: [],
      largeModules: [],
      potentialOptimizations: [],
    };

    stats.modules.forEach((module) => {
      analysis.totalSize += module.size;
      analysis.modules.push({
        name: module.name,
        size: module.size,
        reasons: module.reasons,
      });

      // Flag large modules for review
      if (module.size > 50000) {
        // > 50KB
        analysis.largeModules.push(module);
      }

      // Detect potential tree shaking issues
      if (module.name.includes('node_modules')) {
        if (module.name.includes('lodash') && module.size > 10000) {
          analysis.potentialOptimizations.push({
            module: module.name,
            issue: 'Large lodash import - consider individual functions',
            potentialSavings: module.size * 0.8, // Estimate 80% savings
          });
        }

        if (module.name.includes('@mui') && module.size > 20000) {
          analysis.potentialOptimizations.push({
            module: module.name,
            issue: 'Large MUI import - consider individual components',
            potentialSavings: module.size * 0.6, // Estimate 60% savings
          });
        }
      }
    });

    return analysis;
  }

  checkViolations(analysis) {
    const violations = [];

    // Check total bundle size
    if (analysis.totalSize > this.thresholds.maxBundleSize) {
      violations.push(
        `Bundle size ${(analysis.totalSize / 1024).toFixed(1)}KB exceeds threshold ${(this.thresholds.maxBundleSize / 1024).toFixed(1)}KB`,
      );
    }

    // Check for large modules
    analysis.largeModules.forEach((module) => {
      if (module.size > this.thresholds.maxModuleSize) {
        violations.push(
          `Module ${module.name} (${(module.size / 1024).toFixed(1)}KB) exceeds threshold`,
        );
      }
    });

    return violations;
  }

  generateReport(analysis) {
    const report = `
# Tree Shaking Report

## Bundle Analysis
- **Total Size**: ${(analysis.totalSize / 1024).toFixed(1)}KB
- **Module Count**: ${analysis.modules.length}
- **Large Modules**: ${analysis.largeModules.length}

## Potential Optimizations
${analysis.potentialOptimizations
  .map(
    (opt) =>
      `- **${opt.module}**: ${opt.issue} (potential savings: ${(opt.potentialSavings / 1024).toFixed(1)}KB)`,
  )
  .join('\n')}

## Largest Modules
${analysis.largeModules
  .sort((a, b) => b.size - a.size)
  .slice(0, 10)
  .map((module) => `- ${module.name}: ${(module.size / 1024).toFixed(1)}KB`)
  .join('\n')}
`;

    fs.writeFileSync('tree-shaking-report.md', report);
    console.log('📊 Tree shaking report generated: tree-shaking-report.md');
  }
}

// Run the check
const monitor = new TreeShakingMonitor({
  maxBundleSize: 500 * 1024, // 500KB
  maxModuleSize: 100 * 1024, // 100KB
});

monitor.checkTreeShaking().catch(console.error);
```

## Bundle Analysis Integration

When using webpack-bundle-analyzer with tree-shaking, focus on:

- **Unused exports**: Modules importing more than they use
- **Side-effect files**: Files marked with sideEffects but not actually needed
- **Large dependencies**: Libraries that don't tree-shake well

For detailed bundle analysis techniques, see [Bundle Analysis Deep Dive](./bundle-analysis-deep-dive.md).

## Common Pitfalls and Solutions

### Pitfall: Side Effects at Module Scope

```tsx
// ❌ This module does work the moment it's imported
// analytics.ts
window.analyticsQueue = []; // Runs at import time
registerPlugin(trackingPlugin); // So does this

export function track(event: string) {
  window.analyticsQueue.push(event);
}

// Even if nothing ever calls track(), the bundler has to keep those
// top-level statements—removing them could change behavior

// ✅ Move the work into a function the caller opts into
export function createAnalytics() {
  const queue: string[] = [];

  return {
    track(event: string) {
      queue.push(event);
    },
  };
}
```

What matters is what runs at _import_ time. A function that mutates module-level state only when it's called (a counter, a cache) is still removed if nothing imports it.

### Pitfall: CommonJS `require` and Computed Access

```tsx
// ❌ require with computed member access breaks tree shaking
const utils = require('./utils');
const functionName = someCondition ? 'add' : 'subtract';
const result = utils[functionName](a, b);

// ✅ Static imports enable tree shaking
import { add, subtract } from './utils';
const result = someCondition ? add(a, b) : subtract(a, b);
```

### Pitfall: Re-exports Without Tree Shaking

```tsx
// ❌ This re-exports everything from lodash
export * from 'lodash';

// ❌ Naming the exports doesn't help: 'lodash' is a single CommonJS build
export { debounce, throttle } from 'lodash';

// ✅ Re-export from the ES module build instead
export { debounce, throttle } from 'lodash-es';

// ✅ Or use the per-function modules (each one is a default export)
import debounce from 'lodash/debounce';
import throttle from 'lodash/throttle';

export { debounce, throttle };
```

## Next Steps

Effective tree shaking requires:

- **ES modules end to end**: Ship and consume `import`/`export`, and don't let your compiler rewrite them to CommonJS before the bundler sees them
- **Honest `sideEffects` declarations**: List the files that really have side effects so the bundler can skip everything else
- **Statically analyzable imports**: Named imports the bundler can trace, not computed lookups on a namespace object
- **Verification**: Compare builds or open the bundle analyzer after every dependency change—tree shaking fails silently
