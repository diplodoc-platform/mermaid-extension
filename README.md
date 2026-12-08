**english** | [русский](https://github.com/diplodoc-platform/mermaid-extension/blob/master/README.ru.md)

---

[![NPM version](https://img.shields.io/npm/v/@diplodoc/mermaid-extension.svg?style=flat)](https://www.npmjs.org/package/@diplodoc/mermaid-extension)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=diplodoc-platform_mermaid-extension&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=diplodoc-platform_mermaid-extension)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=diplodoc-platform_mermaid-extension&metric=coverage)](https://sonarcloud.io/summary/new_code?id=diplodoc-platform_mermaid-extension)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=diplodoc-platform_mermaid-extension&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=diplodoc-platform_mermaid-extension)
[![Reliability Rating](https://sonarcloud.io/api/project_badges/measure?project=diplodoc-platform_mermaid-extension&metric=reliability_rating)](https://sonarcloud.io/summary/new_code?id=diplodoc-platform_mermaid-extension)
[![Security Rating](https://sonarcloud.io/api/project_badges/measure?project=diplodoc-platform_mermaid-extension&metric=security_rating)](https://sonarcloud.io/summary/new_code?id=diplodoc-platform_mermaid-extension)

# Diplodoc Mermaid extension

This is extension for Diplodoc platform which adds support for Mermaid diagrams.

Extension contains some parts:

- [Prepared Mermaid runtime](#prepared-mermaid-runtime)
- [MarkdownIt transform plugin](#markdownit-transform-plugin)
- [React hook and component for smart control of Mermaid](#react-hook-and-component-for-smart-control-of-mermaid)

## Quickstart

Version 3 requires Markdown-it 15.0.3 or later within major version 15.

Attach plugin to transformer

```js
import mermaid from '@diplodoc/mermaid-extension';
import transform from '@diplodoc/transform';

const {result} = await transform(
  `
\`\`\`mermaid
graph TD
    A[Christmas] -->|Get money| B(Go shopping)
\`\`\`
`,
  {
    plugins: [mermaid.transform({bundle: false})],
  },
);
```

Add mermaid runtime to your final page

```html
<html>
  <head>
    <!-- Read more about '_assets/mermaid-extension.js' in 'MarkdownIt transform plugin' section -->
    <script src="_assets/mermaid-extension.js" async />
  </head>
  <body style="background: #000">
    ${result.html}
    <script>
      // Read more about 'mermaidJsonp' in 'Prepared Mermaid runtime' section
      window.mermaidJsonp = window.mermaidJsonp || [];
      window.mermaidJsonp.push((mermaid) => {
        mermaid.initialize({theme: 'dark'});
        mermaid.run();
      });
    </script>
  </body>
</html>
```

## Prepared Mermaid runtime

The problem with Mermaid is that it has big bundle size.
The most expected behavior is loading it asynchronously.
But if we want to disable Mermaid's `startOnLoad` option, then we don't know when the Mermaid will be initialized.

**Prepared Mermaid runtime** designed to solve this problem.
We disable Mermaid's `startOnLoad` option to precise control render step.
Then we add `mermaidJsonp` global callback to handle Mermaid's loading.

Also, we limit exposed Mermaid API by two methods:

- `initialize` - configure mermaid before next render
- `run` - start diagrams rendering

Usage example:

```js
window.mermaidJsonp = window.mermaidJsonp || [];

// This callback will be called when runtime is loaded
window.mermaidJsonp.push((mermaid) => {
  mermaid.initialize({theme: 'dark'});
  mermaid.run();
});

// You can configure more than one callback
window.mermaidJsonp.push((mermaid) => {
  console.log('Render diagrams');
});
```

Pass an optional `AbortSignal` to `run({nodes, signal})` when the host owns a page or
component lifetime. Aborting stops pending diagrams and releases the active diagram's
keyboard and pointer controls. An in-flight Mermaid render can finish, but an aborted run
discards its result without rejecting and leaves the previous diagram in place. A subsequent
run can reuse the same elements with a new signal.

### Custom initialize options

Exposed `mermaid.initialize` method has extra configuration options:

- `zoom` - Enable diagram _zoom and explore_ feature. Can be boolean or object with inner props.<br>
  (Default: false)<br>
  - `showMenu` - Show navigation menu.<br>
    (Default: false)
  - `bindKeys` - Enable `wasd` controls.<br>
    Use `w/a/s/d` to explore diagram, `e/q` to zoom in/out and `r` to reset diagram position.<br>
    (Default: false)
  - `maximumScale` - Maximum zoom scale.<br>
    (Default: 5)
  - `resetOnBlur` - Reset diagram position on outer click.<br>
    (Default: false)

## MarkdownIt transform plugin

Plugin for [@diplodoc/transform](https://github.com/diplodoc-platform/transform) package.

Configuration:

- `runtime` - name of runtime script which will be exposed in results `script` section.<br>
  (Default: `_assets/mermaid-extension.js`)<br>

- `bundle` - boolean flag to enable/disable copying of bundled runtime to target directory.<br>
  Where target directory is `<transformer output option>/<plugin runtime option>`<br>
  Default: true<br>

- `classes` - additional classes which will be added to Mermaid's diagrams.<br>
  Example: `my-own-class and-other-class`<br>

## React hook and component for smart control of Mermaid

`MermaidRuntime` aborts its previous run when the effect restarts or the component unmounts.
It also honors the optional `signal` supplied by the caller.

```tsx
import React from 'react';
import {transform} from '@diplodoc/transform';
import mermaid from '@diplodoc/mermaid-extension/plugin';
import {MermaidRuntime} from '@diplodoc/mermaid-extension/react';

const MERMAID_RUNTIME = 'extension:mermaid';

const Doc: React.FC = ({content}) => {
  const result = transform(content, {
    plugins: [
      // Initialize plugin for client/server rendering
      mermaid.transform({
        // Do not touch file system
        bundle: false,
        // Set custom runtime name for searching in result scripts
        runtime: MERMAID_RUNTIME,
      }),
    ],
  });

  // Load mermaid only if one or more diagram should be rendered
  if (result.script.includes(MERMAID_RUNTIME)) {
    // Load oversized mermaid runtime asynchronously
    import('@diplodoc/mermaid-extension/runtime');
  }

  return <div dangerouslySetInnerHTML={{__html: result.html}} />;
};

export const App: React.FC = ({theme}) => {
  return (
    <>
      <Doc
        content={`
            \`\`\`mermaid
            graph TD
                A[Christmas] -->|Get money| B(Go shopping)
                B --> C{Let me think}
            \`\`\`
        `}
      />
      <MermaidRuntime
        zoom={{
          showMenu: true,
          bindKeys: true,
          resetOnBlur: true,
        }}
      />
    </>
  );
};
```

For detailed information about architecture, development, and contributing, see [AGENTS.md](./AGENTS.md).
