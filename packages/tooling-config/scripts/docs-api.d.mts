import type { ChildProcess } from "node:child_process";

/** Outcome of a spawned child process: it exited, or it failed to start. */
type SpawnResult =
  | { type: "exit"; exitCode: number | null; signal: NodeJS.Signals | null }
  | { type: "error"; err: unknown };

/** Resolve with how the child process ended: spawned and exited, or failed to spawn. */
export function waitForProcess(child: ChildProcess): Promise<SpawnResult>;

/** Throw a descriptive error unless the TypeDoc process exited cleanly. */
export function assertTypeDocSucceeded(result: SpawnResult): void;

/** Run TypeDoc through Bun using the shared API configuration. */
export function generateTypeDoc(): Promise<void>;

/** Whether a file is a generated helper page that sits in a nested folder. */
export function isRemovableGeneratedFile(name: string, depth: number): boolean;

/** Delete generated helper pages from nested folders only. */
export function removeGeneratedFiles(
  dir?: string,
  depth?: number,
): Promise<void>;

/** Sidebar label of a category folder; first-level folders carry the workspace scope. */
export function categoryLabel(fullPath: string, depth: number): string;

/** Create _category_.json files recursively up to maxDepth for generated indexes. */
export function createCategoryFiles(
  dir: string,
  depth: number,
  maxDepth: number,
): Promise<void>;
