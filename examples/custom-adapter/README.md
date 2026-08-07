# `@quicio/speck` custom adapter example

A runnable third-party adapter that proves the public registration
surface works end-to-end.

## What it does

The example adapter (`ChangelogAdapter`) indexes a top-level
`CHANGELOG.md` and emits one canonical artifact per `## [version]`
heading. It uses no external dependencies and lives entirely under
`examples/custom-adapter/`.

## Run it

From the repo root:

```bash
# Run the integration test that loads this example as a real plugin.
pnpm test tests/external-adapter
```

The test registers the example, runs `resolveAndLoad` over
`fixture/`, and asserts the artifacts carry
`conventionId = 'example-changelog'` and merge cleanly with the
built-in conventions.

## Copy-paste into your own package

```ts
import { adapterRegistry, resolveAndLoad } from '@quicio/speck';
import './changelog-adapter.js'; // self-registers as a side effect
const graph = await resolveAndLoad(rootDir);
```

## Current limitations

The CLI does **not** dynamically import adapter modules named in
`speck.config.yaml`. To use a custom adapter today you must `import`
it explicitly somewhere reachable at startup (a script entry, an
ESM `import` from a top-level file your toolchain picks up, etc.).
Dynamic config-driven loading is tracked as a separate follow-up
under the OpenSpec change `add-external-adapter-example`.
