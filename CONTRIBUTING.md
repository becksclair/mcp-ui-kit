# Contributing

Start with the [local setup](README.md#run-locally). Run `bun run format` to apply fixes and `bun run verify` for formatting, lint, strict bundler and NodeNext checks, a production build and Chromium tests.

Keep native button props in [Button](src/button.tsx) and its [public declaration](src/index.d.ts) aligned. Exercise changes through the root import in the [example](tests/example.tsx) and [role-based tests](tests/button.spec.ts). Keep caller state and host integration in the consumer.

Group related lines together. [Lint](.oxlintrc.json) separates setup from actions and work from returns. Leave a blank line when responsibility changes within markup or between interactions and their next setup. Keep a label with its control.

## Refresh the registry

Use the [upstream archive](https://codeload.github.com/bilalgursen/liquid-glass/tar.gz/ce60ac1563d41a28db965233eeb793e6608b7774) extracted to a temporary directory. Pass its root (containing `src/docs/content.ts`) to `bun run sync:registry /path/to/extracted-source`. Normal builds and installs use the generated files directly.

The [sync script](scripts/sync-registry.mjs) verifies the source digest before loading the upstream registry. Its inputs are the license, registry definition and sorted Liquid Glass sources. The registry applies upstream release filters. The script emits strict ESM and declarations, marks styled elements including portal content, precompiles scoped Tailwind utilities without preflight, and adds [canvas fallbacks](scripts/base.css). Change the generator and regenerate together. Keep the upstream MIT notice and third-party notices with the shipped code.

For a new pin, compare the live entries, source imports, UI SDK pins and licenses before updating the digest. Review the generated diff, including removed modules. Run `bun run verify` and `bun run check:consumer`. The latter installs a packed archive with scripts disabled in a temporary project and checks React 19 types, runtime entry names, notices, Vite output and CSS inclusion.

To check an immutable GitHub install after merge, run `bun run check:consumer <full-commit-sha>`. This uses the same clean consumer and checks the requested SHA in Bun's lockfile.
