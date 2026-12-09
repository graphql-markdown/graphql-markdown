---
name: cli-design
description: Design or review command-line interfaces (commands, subcommands, flags, output, errors, help, deprecations, telemetry) for the gqlmd / graphql-to-doc CLI and the Docusaurus plugin command. Use before adding, renaming or removing a CLI command or flag, changing what a command prints, or reviewing a plan or PR that touches packages/cli or packages/docusaurus extendCli.
---

# CLI design

Sources: [clig.dev](https://clig.dev/), [bettercli.org](https://bettercli.org/) (configuration, help page, exit codes, messaging, analytics), [GitHub Copilot CLI best practices](https://docs.github.com/en/copilot/how-tos/copilot-cli/cli-best-practices). Project rules come from past decisions in this repo and override the generic guidance when they conflict.

## Workflow

1. Write the **user-facing surface first**: the exact invocations, output and error text, in every context (`gqlmd`, `npx docusaurus …`, multi-project `graphql-to-doc:<id>`). Fill in a behavior table (invocation → result) before writing any code.
2. Check the surface against the checklist below. Every "no" needs a written reason.
3. Check the **commander constraints** (section below). Most CLI bugs in this repo come from them.
4. Plan the compatibility path (deprecation), the docs and the release note together with the code.

## Checklist

### Naming and structure

- Subcommands use **noun verb**, the way `gqlmd telemetry status` and `gqlmd config show` do. Pick one pattern and keep it across the tool.
- Avoid names that are easy to confuse (`update`/`upgrade`, `config` the file vs `config` the command). A flag name must not clash with a flag the host CLI already has: Docusaurus has `--config <path>`.
- Every flag has a long form. Single-letter flags are only for the most common ones. Never reuse a conventional short flag for something else: `-h` means help and `-v`/`-V` mean version. (`-h` was once the short form of `--homepage`; it is deprecated and being freed for help.)
- Prefer flags to positional arguments; they're clearer and easier to extend. A positional argument is fine only for the command's main object.
- Use standard flag names where they exist: `--json`, `--dry-run`, `--quiet`, `--force`, `--no-<x>`, `--version`, `--help`.
- A flag that changes what a command _does_ (print instead of generate) is a smell. Prefer a command. If the host CLI rules out a command (the Docusaurus plugin), use a flag with a name that states the action: `--print-config`, not `--config`.

### Output

- **stdout is for the command's result**; **stderr is for messages** (progress, warnings, notices, errors). Piping stdout must never pick up a warning.
- Human output is the default. Scripts get a stable, machine-readable form: `--json`, or `--format json|yaml`. Human output may change between versions; JSON output is a contract.
- Don't decorate stderr with `WARN`/`ERR` labels except in verbose mode. Use the shared logger (`log(msg, LogLevel.warn)`) so the Docusaurus logger formats it, and guard one-time notices so they print once per process.
- Never print secrets. Schema URLs with credentials, headers and tokens are masked in any output a user might paste into an issue. Reuse the masking helpers the watch log already uses.
- When there's nothing to print, say so in one line; don't leave silence that looks like a hang.

### Help and discoverability

- `--help` works on every command and subcommand; examples come first and the most common flags lead. `-h` must show help too.
- A top-level `--help` lists every command. The Docusaurus (commander v5) help **does not list nested subcommands**, so anything nested has to be documented as well.
- A deprecated flag's help text names its replacement.
- After an action, suggest the next step when it's obvious ("Run `gqlmd graphql-to-doc` to generate").

### Errors and exit codes

- Write errors for humans: what failed, why, and how to fix it, with no stack trace (`program.ts` `run()` prints only `Error: <message>`).
- An unknown option or command is an error. Suggest the closest match but **never auto-correct**. Keep commander's "Did you mean" suggestions under the `gqlmd` root.
- Unsupported settings throw. Removed option names are never special-cased.
- Exit codes: `0` on success, `1` on failure. Don't invent more codes without a strong reason. A status command (`telemetry status`) exits `0` whatever the status is.
- Validate early: check flag combinations (`--watch` with `--print-config`, `--format` without a print flag) before any network or file I/O.

### Configuration

- Precedence, highest first: CLI flags, then framework or plugin options, then GraphQL Config, then defaults. Document it, and don't add a source without placing it in that order.
- Make the **effective state visible**: there is a command or flag that prints the resolved configuration (`gqlmd config show`, `--print-config`).
- Read-only commands have **no side effects**: no file writes, no diff cache updates, no telemetry.

### Telemetry

- Opt-out telemetry is disclosed the first time it runs, is easy to disable (`--no-telemetry`, `DO_NOT_TRACK`, `gqlmd telemetry disable`) and stays easy to inspect (`gqlmd telemetry status`).
- Collect only what's needed. Config values are masked through `CLI_RULES` (`packages/telemetry/src/sanitize.ts`, typed `Record<keyof CliOptions, Rule>`, so every new `CliOptions` key needs a rule). Free-text values are never sent.
- Print-only and inspection commands skip telemetry (`skipTelemetry` in the run context). They must not use up the de-duplicated event of a real run.
- Telemetry sends late, with a short timeout, and fails silently.

### Compatibility: commands and flags are a public interface

- Changes are additive. To rename, add the new name and keep the old one as a **deprecated alias** that still works and warns once, naming the replacement in the context it was run from (for example `gqlmd config show` under `gqlmd`, `--print-config` under Docusaurus).
- Warn in the **CLI action**, not in the programmatic API. Programmatic options get a TSDoc `@deprecated` that points to the replacement API.
- Removal ships in a later **minor** release with a "⚠️ Breaking change" note and an upgrade guide entry (`docs/guides/upgrade-<version>.md`, showing the warning text and a `diff` example). Releases are never major.
- Keep doc anchors of renamed flags (`#--config`), since changelogs link to them.

## Commander constraints in this repo

- `@graphql-markdown/cli` uses **commander v15**. `@docusaurus/core` uses **commander ^5.1.0**, and `extendCli` adds our v15 command to that v5 root.
- How v5 hands off: v5 calls `child._parseCommand(operands, unknown)` directly and **does not await** the returned promise.
  - Everything after that runs on v15 code.
  - Each v15 command needs the `_getCommandAndAncestors` override that stops at ancestors without `_lifeCycleHooks`. A nested subcommand needs it too.
- v15 error paths that walk `.parent` and call v15-only methods crash with a `TypeError` under v5. An example is `unknownOption`, which calls `createHelp()`. Turn those paths off only when a foreign ancestor exists, and keep the suggestions under `gqlmd`.
- Option parsing:
  - v15 is **non-positional by default**: a parent command consumes its known flags wherever they appear, even after a subcommand name.
  - Don't redeclare parent flags on a subcommand; read the parent's `opts()` instead.
  - Variadic options (`--only`, `--skip`) swallow the operands that follow them.
- Test new CLI surface under **both roots**:
  - a v15 root (`new Command().addCommand(...)`);
  - a v5 root, using the `commander5` (`npm:commander@5.1.0`) devDependency of `packages/cli` (added by #3895; add it if missing), waiting for the action with `vi.waitFor`.

## Deliverables for a CLI change

- Behavior table, including error cases and both CLI contexts.
- Code, with named constants for every message, default and allowed value list.
- Tests for each row of the table, plus the v5-root test.
- Changeset: minor for a new surface; deprecations get an example.
- Docs PR, separate, merged after the release: `docs/reference/settings.md` (flags table plus a section per flag or command, with npm/pnpm/yarn/bun tabs), and an upgrade guide entry for deprecations and removals.
