# Contributing

Start with the [local setup](README.md#run-locally). Run `bun run format` to apply fixes and `bun run verify` for formatting, lint, strict bundler and NodeNext checks, a production build and Chromium tests.

Keep native button props in [Button](src/button.tsx) and its [public declaration](src/index.d.ts) aligned. Exercise changes through the root import in the [example](tests/example.tsx) and [role-based tests](tests/button.spec.ts). Keep caller state and host integration in the consumer.

Group related lines together. [Lint](.oxlintrc.json) separates setup from actions and work from returns. Leave a blank line when responsibility changes within markup or between interactions and their next setup. Keep a label with its control.
