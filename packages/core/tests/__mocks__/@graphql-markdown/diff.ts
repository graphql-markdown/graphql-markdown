import { vi } from "vitest";

/**
 * Mock of the `@graphql-markdown/diff` package for core unit tests.
 *
 * Every export core probes at runtime must be declared here: the Vitest
 * module mocker throws when a mocked module is asked for an export its
 * factory did not declare. Optional exports are declared as `vi.fn()` so
 * tests can spy on them; tests that need an export to be *absent* declare
 * the key as `undefined` in their own `vi.mock` factory instead.
 */
export const checkSchemaChanges = vi.fn();
export const updateSchemaReference = vi.fn();
export const validateOptions = vi.fn();
export const getSchemaChanges = vi.fn();
export const compareSchemas = vi.fn();
export const getSchemaHash = vi.fn();
