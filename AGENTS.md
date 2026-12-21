<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

## Project conventions

- **Stack:** Bun monorepo (`bun@1.4.5`), TS built with `tsgo`, tests in vitest, Node >=22.12. Turbo for task orchestration.
- **Commits:** atomic, each includes its own tests. Use cz-emoji messages (e.g. `✨ feat(...)`, `🐛 fix(...)`, `🧪 test(...)`, `📝 docs(...)`, `🔧 chore(...)`).
- **Before committing**, run in each touched package: `bun run ts:check`, `bun run lint`, `bun run test`. Fix failures. Don't touch unrelated files.
- **Git safety:** NEVER run `git stash`, `git reset`, `git checkout -- <path>`, `git restore`, `git clean` or `git rebase`. The repo holds the user's own stashes. To compare against a clean tree, use `git diff` or `git show HEAD:<path>`.
- **Staging:** stage files explicitly; never use `git add -A`. Never commit anything under `.claude/` or `.vibe/`.
- **Tools:** run from `node_modules/.bin` (`tsgo`, `eslint`, `vitest`) when `bun run` fails in sandboxed environments.
- **Package layout:** copy from `packages/logger` for new packages — package.json scripts, tsconfig*, vitest.config.mjs, tsdoc/typedoc and stryker configs, README, LICENSE.

## Review-quality rules (learned from PR #3950 feedback)

- **No suppressions over fixes:** prefer restructuring code so a linter rule (NOSONAR, eslint-disable) is not needed at all. If a suppression is unavoidable, say why in the comment and flag it in the PR description.
- **Verify linter fixes land:** after changing a regex/sort/function to satisfy SonarCloud, re-query the SonarCloud API for that rule+file — a cosmetic edit can leave the issue open.
- **Atomic commits, truly atomic:** one logical change per commit, small enough to review from the diff alone. A 350-line adapter rewrite in one commit is too big — split by concern (adapter skeleton, then each bug fix, then tests).
- **Helpers live in neutral homes:** don't park a utility in an unrelated module (e.g. a comparator in `types.ts`). Put it in its own file or the package's shared utils.
- **Tests assert the right invariant:** check *which* items survive (e.g. which commits remain after a cap), not just counts.
- **Review your own diff before pushing:** read the full diff for logic bugs (edge cases, off-by-one, wrong flag) instead of waiting for bot review to find them. Run the full check suite locally before each push, not after CI flags it.
