import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CANCEL = Symbol.for("cancel");

const mocks = vi.hoisted(() => {
  return {
    spawn: vi.fn(),
    detect: vi.fn(),
    getUserAgent: vi.fn(),
    prompts: {
      intro: vi.fn(),
      outro: vi.fn(),
      cancel: vi.fn(),
      select: vi.fn(),
      text: vi.fn(),
      confirm: vi.fn(),
      spinner: vi.fn(() => {
        return { start: vi.fn(), stop: vi.fn() };
      }),
      isCancel: vi.fn((v: unknown) => {
        return v === Symbol.for("cancel");
      }),
      log: {
        info: vi.fn(),
        success: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      },
    },
  };
});

vi.mock("node:child_process", () => {
  return { spawn: mocks.spawn };
});
vi.mock("package-manager-detector", () => {
  return { detect: mocks.detect, getUserAgent: mocks.getUserAgent };
});
vi.mock("@clack/prompts", () => {
  return mocks.prompts;
});

import {
  main,
  parseCliArgs,
  run,
  validateProjectDir,
} from "../../lib/create.mjs";
import { writeDocusaurusConfig } from "../../lib/frameworks/docusaurus.mjs";
import { writeGraphqlrc } from "../../lib/rewrites/graphqlrc.mjs";
import { findIndentedLine } from "../../lib/rewrites/lines.mjs";
import {
  removeWatchBlock,
  writeAppConfig,
  writeGenerateDocs,
  writeNuxtConfig,
  writeReadme,
} from "../../lib/frameworks/nuxt.mjs";
import {
  copyDirRecursive,
  placeSchema,
  toPackageName,
  writePackageJson,
} from "../../lib/project.mjs";
import {
  detectLoader,
  isRemoteSchemaSource,
  validateGraphQLSchema,
} from "../../lib/schema.mjs";
import {
  initGitRepo,
  installDependencies,
  isGitAvailable,
  runCommand,
} from "../../lib/tasks.mjs";

const templates = path.join(import.meta.dirname, "../../templates");
const VALID_SDL = "type Query { hello: String }\n";

let work: string;

/** Copy a template into a fresh temp dir. */
const stage = (framework: string): string => {
  const dir = path.join(work, `stage-${framework}`);
  copyDirRecursive(path.join(templates, framework), dir, [/^node_modules$/]);
  return dir;
};
const read = (...p: string[]): string => {
  return fs.readFileSync(path.join(...p), "utf-8");
};

/** Make mocked spawn emit a close/error event. */
const spawnResult = (code: Error | number): void => {
  mocks.spawn.mockImplementation(() => {
    const proc = new EventEmitter();
    queueMicrotask(() => {
      return code instanceof Error
        ? proc.emit("error", code)
        : proc.emit("close", code);
    });
    return proc;
  });
};

beforeEach(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), "gqlmd-test-"));
  mocks.detect.mockResolvedValue({ name: "pnpm" });
  mocks.getUserAgent.mockReturnValue(null);
  // Default: not inside a git work tree, so initGitRepo proceeds to git init.
  mocks.spawn.mockImplementation((cmd: string, args: string[]) => {
    const proc = new EventEmitter();
    const isProbe = cmd === "git" && args[0] === "rev-parse";
    queueMicrotask(() => {
      return proc.emit("close", isProbe ? 1 : 0);
    });
    return proc;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  mocks.spawn.mockReset();
  mocks.detect.mockReset();
  mocks.getUserAgent.mockReset();
  mocks.prompts.select.mockReset();
  mocks.prompts.text.mockReset();
  mocks.prompts.confirm.mockReset();
  for (const fn of Object.values(mocks.prompts.log)) fn.mockClear();
  mocks.prompts.outro.mockClear();
  mocks.prompts.cancel.mockClear();
  fs.rmSync(work, { recursive: true, force: true });
});

describe("pure helpers", () => {
  it.each([
    ["https://x.dev/graphql", "UrlLoader"],
    ["github:a/b/c.graphql", "GithubLoader"],
    ["git:a/b#main:c.graphql", "GitLoader"],
    ["schema.json", "JsonFileLoader"],
    ["schema.ts", "CodeFileLoader"],
    ["schema.graphql", "GraphQLFileLoader"],
    ["schema.unknown", "GraphQLFileLoader"],
  ])("detectLoader(%s) -> %s", (source, className) => {
    expect(detectLoader(source).className).toBe(className);
  });

  it("isRemoteSchemaSource", () => {
    expect(isRemoteSchemaSource("https://a")).toBe(true);
    expect(isRemoteSchemaSource("github:a")).toBe(true);
    expect(isRemoteSchemaSource("./a.graphql")).toBe(false);
  });

  it("copyDirRecursive honors exclusions and nests", () => {
    const src = path.join(work, "src");
    fs.mkdirSync(path.join(src, "a/b"), { recursive: true });
    fs.mkdirSync(path.join(src, "node_modules"));
    fs.writeFileSync(path.join(src, "a/b/f.txt"), "x");
    fs.writeFileSync(path.join(src, "node_modules/n.txt"), "x");
    const dst = path.join(work, "dst");
    copyDirRecursive(src, dst, [/^node_modules$/]);
    expect(fs.existsSync(path.join(dst, "a/b/f.txt"))).toBe(true);
    expect(fs.existsSync(path.join(dst, "node_modules"))).toBe(false);
  });

  it("validateGraphQLSchema", async () => {
    const good = path.join(work, "g.graphql");
    const bad = path.join(work, "b.graphql");
    fs.writeFileSync(good, VALID_SDL);
    fs.writeFileSync(bad, "type {");
    expect(await validateGraphQLSchema(good)).toBe(true);
    expect(await validateGraphQLSchema(bad)).toBe(false);
    expect(await validateGraphQLSchema(path.join(work, "missing"))).toBe(false);
  });

  describe("validateProjectDir", () => {
    it("accepts empty input when the default dir does not exist", () => {
      // process.chdir is unsupported in vitest workers; path.resolve reads cwd().
      vi.spyOn(process, "cwd").mockReturnValue(work);
      expect(validateProjectDir("")).toBeUndefined();
      expect(validateProjectDir(undefined)).toBeUndefined();
    });

    it("accepts a non-existent path and an empty dir", () => {
      const empty = path.join(work, "empty");
      fs.mkdirSync(empty);
      expect(validateProjectDir(path.join(work, "nope"))).toBeUndefined();
      expect(validateProjectDir(empty)).toBeUndefined();
    });

    it("rejects a non-empty dir", () => {
      const full = path.join(work, "full");
      fs.mkdirSync(full);
      fs.writeFileSync(path.join(full, "f.txt"), "x");
      expect(validateProjectDir(full)).toMatch(/is not empty/);
    });

    it("rejects a path that is a file", () => {
      const file = path.join(work, "file.txt");
      fs.writeFileSync(file, "x");
      expect(validateProjectDir(file)).toMatch(/is a file/);
    });
  });

  it("parseCliArgs", () => {
    expect(parseCliArgs(["--yes", "-d", "x", "--no-git"])).toEqual({
      yes: true,
      dir: "x",
      "no-git": true,
      positionals: [],
      extraPositionals: [],
    });
  });

  it("parseCliArgs flags extra positionals when --dir is given", () => {
    expect(parseCliArgs(["a", "b"]).extraPositionals).toEqual(["b"]);
    expect(parseCliArgs(["--dir", "x", "b"]).extraPositionals).toEqual(["b"]);
    expect(parseCliArgs(["--dir", "x"]).extraPositionals).toEqual([]);
  });

  it("parseCliArgs takes a positional dir, --dir wins", () => {
    expect(parseCliArgs(["my-docs", "-y"])).toMatchObject({
      dir: "my-docs",
      yes: true,
    });
    expect(parseCliArgs(["a", "--dir", "b"]).dir).toBe("b");
  });

  it("toPackageName", () => {
    expect(toPackageName("/x/Workspace")).toBe("workspace");
    expect(toPackageName("/x/My Docs!")).toBe("my-docs");
    expect(toPackageName("/x/.hidden")).toBe("hidden");
    expect(toPackageName("/x/___")).toBe("my-graphql-docs");
    expect(toPackageName("docs---")).toBe("docs");
    expect(toPackageName(`a${"-".repeat(50000)}b`)).toBe(
      `a${"-".repeat(50000)}b`,
    );
  });
  it("findIndentedLine", () => {
    const text = "a:\n    loaders:\n\t  X: 'p.q'\n";
    expect(findIndentedLine(text, "X: 'p.q'")).toEqual({
      line: "\t  X: 'p.q'",
      indent: "\t  ",
    });
    // Content is matched literally, not as a pattern.
    expect(findIndentedLine(text, "X: 'p?q'")).toBeUndefined();
    expect(findIndentedLine(text, "missing")).toBeUndefined();
  });
});

describe("write* helpers (nuxt)", () => {
  it("writeAppConfig: no-op, title, color, and throws", () => {
    const dir = stage("nuxt");
    const file = path.join(dir, "app", "app.config.ts");
    const before = read(file);
    writeAppConfig(dir, "", "");
    expect(read(file)).toBe(before);
    writeAppConfig(dir, 'Ti"tle', "blue");
    expect(read(file)).toContain('siteTitle: "Ti\\"tle"');
    expect(read(file)).toContain('primary: "blue"');
    expect(() => {
      return writeAppConfig(dir, "Again", "");
    }).toThrow(/siteTitle/);
    fs.writeFileSync(file, "siteTitle: 'My API'\n");
    expect(() => {
      return writeAppConfig(dir, "", "red");
    }).toThrow(/defineAppConfig/);
  });

  it("writeAppConfig: title identical to the template's does not throw", () => {
    const dir = stage("nuxt");
    const file = path.join(dir, "app", "app.config.ts");
    expect(() => {
      return writeAppConfig(dir, "My API", "");
    }).not.toThrow();
    expect(read(file)).toContain('siteTitle: "My API"');
  });

  it("writeGenerateDocs: default and non-default loader, throw", () => {
    const dir = stage("nuxt");
    const def = detectLoader("a.graphql");
    writeGenerateDocs(dir, "./schema/example.graphql", def);
    writeGenerateDocs(
      dir,
      "https://x/graphql",
      detectLoader("https://x/graphql"),
    );
    const out = read(dir, "generate-docs.ts");
    expect(out).toContain("schema: 'https://x/graphql'");
    expect(out).toContain("UrlLoader");
    expect(() => {
      return writeGenerateDocs(dir, "./other.graphql", def);
    }).toThrow(/nothing matched/);
  });

  it("writeGenerateDocs: default loader with assumeValidSDL uses the long form", () => {
    const dir = stage("nuxt");
    const file = detectLoader("a.graphql");
    writeGenerateDocs(dir, "./api.graphql", {
      ...file,
      options: { assumeValidSDL: true },
    });
    const out = read(dir, "generate-docs.ts");
    expect(out).toContain(
      "{ module: '@graphql-tools/graphql-file-loader', options: { 'assumeValidSDL': true } }",
    );
  });

  it("writeGenerateDocs: migrated headers read from env vars", () => {
    const dir = stage("nuxt");
    const url = detectLoader("https://x/graphql");
    writeGenerateDocs(dir, "https://x/graphql", {
      ...url,
      options: {
        ...url.options,
        headers: { Authorization: "${GQLMD_HEADER_AUTHORIZATION}" },
      },
    });
    expect(read(dir, "generate-docs.ts")).toContain(
      "options: { headers: { 'Authorization': process.env.GQLMD_HEADER_AUTHORIZATION } }",
    );
  });

  it("writeGenerateDocs/writeNuxtConfig/writeReadme: escape quotes and $ patterns in schemaRef", () => {
    const ref = "https://x/it's$&$'$$";
    const dir = stage("nuxt");
    writeGenerateDocs(dir, ref, detectLoader(ref));
    expect(read(dir, "generate-docs.ts")).toContain(
      "schema: 'https://x/it\\'s$&$\\'$$',",
    );
    writeNuxtConfig(dir, "./s$&.graphql", false);
    expect(read(dir, "nuxt.config.ts")).toContain("./s$&.graphql");
    writeReadme(dir, ref, ref, detectLoader(ref));
    expect(read(dir, "README.md")).toContain(`\`${ref}\``);
  });

  it("github: sources wire GITHUB_TOKEN into the loader and README", () => {
    const ref = "github:owner/repo#main:schema.graphql";
    const dir = stage("nuxt");
    writeGenerateDocs(dir, ref, detectLoader(ref));
    expect(read(dir, "generate-docs.ts")).toContain(
      "GithubLoader: { module: '@graphql-tools/github-loader', options: { token: process.env.GITHUB_TOKEN } }",
    );
    writeReadme(dir, ref, ref, detectLoader(ref));
    expect(read(dir, "README.md")).toContain("GITHUB_TOKEN");
  });

  it("removeWatchBlock: removes block, is linear on adversarial input", () => {
    const src =
      "a: 1,\n  // The layer's gqlmd-generate module\n  // more\n  watch: [x, y],\n  b: 2,\n";
    expect(removeWatchBlock(src)).toBe("a: 1,\n  b: 2,\n");
    expect(removeWatchBlock("nothing")).toBe("nothing");
    const evil = `// The layer's gqlmd-generate module${"\n ".repeat(50000)}`;
    const start = Date.now();
    expect(removeWatchBlock(evil)).toBe(evil);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it("writeNuxtConfig: local, remote, throws", () => {
    const dir = stage("nuxt");
    const file = path.join(dir, "nuxt.config.ts");
    const original = read(file);
    writeNuxtConfig(dir, "./schema/schema.json", false);
    expect(read(file)).toContain("./schema/schema.json");
    fs.writeFileSync(file, original);
    writeNuxtConfig(dir, "https://x", true);
    expect(read(file)).not.toContain("fileURLToPath");
    expect(() => {
      return writeNuxtConfig(dir, "https://x", true);
    }).toThrow(/watch block/);
    fs.writeFileSync(file, "nothing");
    expect(() => {
      return writeNuxtConfig(dir, "./other.gql", false);
    }).toThrow(/example.graphql/);
    fs.writeFileSync(
      file,
      original.replace('import { fileURLToPath } from "node:url";\n\n', ""),
    );
    expect(() => {
      return writeNuxtConfig(dir, "https://x", true);
    }).toThrow(/fileURLToPath/);
  });

  it("writePackageJson", () => {
    const dir = stage("nuxt");
    writePackageJson(dir, path.join(work, "my-proj"), detectLoader("a.json"));
    const pkg = JSON.parse(read(dir, "package.json"));
    expect(pkg.name).toBe("my-proj");
    expect(pkg.dependencies["@graphql-tools/json-file-loader"]).toBe("latest");
    writePackageJson(dir, path.join(work, "p2"), detectLoader("a.graphql"));
    expect(JSON.parse(read(dir, "package.json")).name).toBe("p2");
  });

  it("writeReadme: no-op, local, remote, throw", () => {
    const dir = stage("nuxt");
    const loader = detectLoader("a.graphql");
    const before = read(dir, "README.md");
    writeReadme(dir, undefined, "./schema/example.graphql", loader);
    expect(read(dir, "README.md")).toBe(before);
    writeReadme(dir, "a.graphql", "./schema/schema.graphql", loader);
    expect(read(dir, "README.md")).toContain("`./schema/schema.graphql`");
    fs.writeFileSync(path.join(dir, "README.md"), before);
    writeReadme(dir, "https://x", "https://x", detectLoader("https://x"));
    expect(read(dir, "README.md")).toContain("no local schema file");
    fs.writeFileSync(path.join(dir, "README.md"), "# nothing\n");
    expect(() => {
      return writeReadme(dir, "a", "./a", loader);
    }).toThrow(/schema section/);
  });
});

describe("write* helpers (docusaurus)", () => {
  it("writeGraphqlrc: default, url loader, other loader, throws", () => {
    const dir = stage("docusaurus");
    const file = path.join(dir, ".graphqlrc");
    const original = read(file);
    writeGraphqlrc(dir, "./schema/example.graphql", detectLoader("a.graphql"));
    expect(read(file)).toBe(original);
    writeGraphqlrc(dir, "https://x", detectLoader("https://x"));
    expect(read(file)).toContain("method: 'POST'");
    fs.writeFileSync(file, original);
    writeGraphqlrc(dir, "./schema/s.json", detectLoader("s.json"));
    expect(read(file)).toContain(
      "JsonFileLoader: '@graphql-tools/json-file-loader'",
    );
    fs.writeFileSync(file, "nothing");
    expect(() => {
      return writeGraphqlrc(dir, "./s.gql", detectLoader("s.gql"));
    }).toThrow(/nothing matched/);
    fs.writeFileSync(file, "schema: './schema/example.graphql'\n");
    expect(() => {
      return writeGraphqlrc(dir, "./s.json", detectLoader("s.json"));
    }).toThrow(/GraphQLFileLoader/);
  });

  it("writeGraphqlrc: default loader with assumeValidSDL uses the long form", () => {
    const dir = stage("docusaurus");
    writeGraphqlrc(dir, "./api.graphql", {
      ...detectLoader("a.graphql"),
      options: { assumeValidSDL: true },
    });
    const out = read(dir, ".graphqlrc");
    expect(out).toContain("module: '@graphql-tools/graphql-file-loader'");
    expect(out).toContain("assumeValidSDL: true");
  });

  it("writeGraphqlrc: quotes header names and values, refuses line breaks", () => {
    const dir = stage("docusaurus");
    const url = detectLoader("https://x");
    const withHeaders = (headers) => {
      return { ...url, options: { ...url.options, headers } };
    };
    writeGraphqlrc(dir, "https://x", withHeaders({ "X-It's": "${A}" }));
    expect(read(dir, ".graphqlrc")).toContain("'X-It''s': '${A}'");
    const fresh = stage("docusaurus");
    expect(() => {
      return writeGraphqlrc(fresh, "https://x", withHeaders({ A: "x\ny: z" }));
    }).toThrow(/line break/);
  });

  it("writeGraphqlrc: escapes quotes and keeps $ patterns literal", () => {
    const dir = stage("docusaurus");
    const ref = "https://x/it's$&$'$$";
    writeGraphqlrc(dir, ref, detectLoader(ref));
    expect(read(dir, ".graphqlrc")).toContain(
      "schema: 'https://x/it''s$&$''$$'",
    );
  });

  it("writeGraphqlrc: github loader takes GITHUB_TOKEN", () => {
    const dir = stage("docusaurus");
    const ref = "github:owner/repo#main:schema.graphql";
    writeGraphqlrc(dir, ref, detectLoader(ref));
    expect(read(dir, ".graphqlrc")).toContain("token: '${GITHUB_TOKEN}'");
  });

  it("writeDocusaurusConfig: no-op, title, throw", () => {
    const dir = stage("docusaurus");
    const file = path.join(dir, "docusaurus.config.js");
    const before = read(file);
    writeDocusaurusConfig(dir, "");
    expect(read(file)).toBe(before);
    writeDocusaurusConfig(dir, "Hello");
    expect(read(file)).toContain('title: "Hello",');
    expect(() => {
      return writeDocusaurusConfig(dir, "Again");
    }).toThrow(/My API/);
  });

  it("writeDocusaurusConfig: title identical to the template's does not throw", () => {
    const dir = stage("docusaurus");
    const file = path.join(dir, "docusaurus.config.js");
    const before = read(file);
    expect(() => {
      return writeDocusaurusConfig(dir, "My API");
    }).not.toThrow();
    expect(read(file)).toBe(
      before.replace('title: "GraphQL-Markdown",', 'title: "My API",'),
    );
  });

  it("writeDocusaurusConfig: replaces the navbar title too, leaves tagline", () => {
    const dir = stage("docusaurus");
    const file = path.join(dir, "docusaurus.config.js");
    const tagline = /tagline: .*/.exec(read(file))?.[0];
    writeDocusaurusConfig(dir, 'My "Docs"');
    const content = read(file);
    expect(content).toContain('title: "My \\"Docs\\"",');
    expect(content).not.toContain('title: "GraphQL-Markdown",');
    expect(/tagline: .*/.exec(content)?.[0]).toBe(tagline);
  });

  it("placeSchema: local code-first schema is referenced in place, not copied", () => {
    const dir = stage("docusaurus");
    const projectDir = path.join(work, "code-proj");
    const srcDir = path.join(work, "code-src");
    fs.mkdirSync(projectDir, { recursive: true });
    fs.mkdirSync(srcDir, { recursive: true });
    fs.writeFileSync(path.join(srcDir, "schema.mjs"), "export const s = 1;\n");
    const ref = placeSchema(dir, projectDir, path.join(srcDir, "schema.mjs"));
    expect(ref).toBe("../code-src/schema.mjs");
    expect(fs.existsSync(path.join(dir, "schema", "schema.mjs"))).toBe(false);
    expect(fs.existsSync(path.join(dir, "schema", "example.graphql"))).toBe(
      false,
    );
    const inside = placeSchema(dir, srcDir, path.join(srcDir, "schema.ts"));
    expect(inside).toBe("./schema.ts");
  });

  it("placeSchema: dot-named folder keeps the ./ prefix", () => {
    const dir = stage("docusaurus");
    const projectDir = path.join(work, "dot-proj");
    fs.mkdirSync(path.join(projectDir, ".schemas"), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, ".schemas", "schema.ts"),
      "export {};\n",
    );
    const ref = placeSchema(
      dir,
      projectDir,
      path.join(projectDir, ".schemas", "schema.ts"),
    );
    expect(ref).toBe("./.schemas/schema.ts");
  });

  it("placeSchema: absolute relative path is returned as-is with forward slashes", () => {
    const dir = stage("docusaurus");
    const projectDir = path.join(work, "abs-proj");
    fs.mkdirSync(projectDir, { recursive: true });
    const other = path.resolve("/other/schema.ts");
    vi.spyOn(path, "relative").mockReturnValueOnce(other);
    const ref = placeSchema(
      dir,
      projectDir,
      path.join(work, "abs-src", "schema.ts"),
    );
    expect(ref).toBe(other.split(path.sep).join("/"));
    expect(ref.startsWith("./")).toBe(false);
    vi.restoreAllMocks();
  });
});

describe("process helpers", () => {
  it("runCommand resolves, rejects on exit code and spawn error", async () => {
    await expect(runCommand("x", [])).resolves.toBeUndefined();
    spawnResult(2);
    await expect(runCommand("x", [])).rejects.toThrow(/exit code 2/);
    spawnResult(new Error("boom"));
    await expect(runCommand("x", [])).rejects.toThrow("boom");
  });

  it("runCommand reports a missing executable on ENOENT", async () => {
    spawnResult(
      Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" }),
    );
    await expect(runCommand("git", [])).rejects.toThrow(
      "git is not installed or not on your PATH",
    );
  });

  it("isGitAvailable resolves true or false", async () => {
    spawnResult(0);
    await expect(isGitAvailable()).resolves.toBe(true);
    expect(mocks.spawn).toHaveBeenCalledWith(
      "git",
      ["--version"],
      expect.objectContaining({ stdio: "ignore" }),
    );
    spawnResult(new Error("spawn git ENOENT"));
    await expect(isGitAvailable()).resolves.toBe(false);
  });

  it("initGitRepo hints at user.name only when the commit fails", async () => {
    mocks.spawn.mockImplementation((cmd: string, args: string[]) => {
      const proc = new EventEmitter();
      queueMicrotask(() => {
        return proc.emit(
          "close",
          args[0] === "init" ? 0 : args[0] === "add" ? 0 : 1,
        );
      });
      return proc;
    });
    await expect(initGitRepo(work)).rejects.toThrow(/user\.name/);
  });

  it("initGitRepo omits the user.name hint when init fails", async () => {
    spawnResult(1);
    const error = await initGitRepo(work).catch((e: Error) => {
      return e;
    });
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("exit code 1");
    expect((error as Error).message).not.toContain("user.name");
  });

  it("installDependencies uses the package manager's command", async () => {
    await installDependencies("yarn", work);
    expect(mocks.spawn).toHaveBeenCalledWith(
      "yarn",
      ["install"],
      expect.objectContaining({ cwd: work }),
    );
    await installDependencies("unknown-pm", work);
    expect(mocks.spawn).toHaveBeenLastCalledWith(
      "npm",
      ["i"],
      expect.anything(),
    );
    expect(mocks.prompts.log.success).toHaveBeenCalledTimes(2);
  });

  it("failures are thrown, not logged", async () => {
    spawnResult(1);
    await expect(installDependencies("npm", work)).rejects.toThrow(
      /exit code 1/,
    );
    await expect(initGitRepo(work)).rejects.toThrow(/exit code 1/);
    expect(mocks.prompts.log.error).not.toHaveBeenCalled();
  });

  it("initGitRepo probes, then runs init, add, commit silently", async () => {
    await initGitRepo(work);
    expect(
      mocks.spawn.mock.calls.map((c) => {
        return c[1][0];
      }),
    ).toEqual(["rev-parse", "init", "add", "commit"]);
    expect(mocks.spawn).toHaveBeenLastCalledWith(
      "git",
      expect.anything(),
      expect.objectContaining({ stdio: "ignore" }),
    );
  });

  it("initGitRepo skips inside an existing work tree", async () => {
    spawnResult(0);
    await initGitRepo(work);
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    expect(mocks.prompts.log.info).toHaveBeenCalledWith(
      expect.stringContaining("Already inside a git repository"),
    );
  });
});

describe("main", () => {
  const base = (name: string): string[] => {
    return ["--dir", path.join(work, name)];
  };
  const quiet = ["--yes", "--no-install", "--no-git"];

  it("--yes nuxt scaffold with example schema", async () => {
    const code = await main([...base("n"), ...quiet]);
    expect(code).toBe(0);
    expect(JSON.parse(read(work, "n", "package.json")).name).toBe("n");
    expect(mocks.spawn).not.toHaveBeenCalled();
  });

  it.each(["nuxt", "docusaurus"])(
    "%s scaffold contains .gitignore and no gitignore",
    async (framework) => {
      expect(
        await main([...base(framework), ...quiet, "--framework", framework]),
      ).toBe(0);
      const dir = path.join(work, framework);
      expect(fs.existsSync(path.join(dir, ".gitignore"))).toBe(true);
      expect(fs.existsSync(path.join(dir, "gitignore"))).toBe(false);
    },
  );

  it("--yes docusaurus with local schema, title, color warning", async () => {
    const schema = path.join(work, "my.graphql");
    fs.writeFileSync(schema, "type {");
    const dir = path.join(work, "d");
    const code = await main([
      ...base("d"),
      "--yes",
      "--framework",
      "docusaurus",
      "--schema",
      schema,
      "--title",
      "Docs",
      "--color",
      "red",
      "--pm",
      "bun",
    ]);
    expect(code).toBe(0);
    expect(fs.existsSync(path.join(dir, "schema/schema.graphql"))).toBe(true);
    expect(read(dir, "docusaurus.config.js")).toContain('title: "Docs"');
    expect(mocks.prompts.log.warn).toHaveBeenCalledTimes(2);
    expect(mocks.spawn).toHaveBeenCalledTimes(6); // install + git --version + probe + 3 git
  });

  it("--yes nuxt with remote schema falls back to npm", async () => {
    mocks.detect.mockResolvedValue(null);
    const code = await main([
      ...base("r"),
      ...quiet,
      "--schema",
      "https://x.dev/graphql",
    ]);
    expect(code).toBe(0);
    expect(read(work, "r", "package.json")).toContain("url-loader");
    expect(mocks.prompts.outro).toHaveBeenCalledWith(
      expect.stringContaining("npm run dev"),
    );
  });

  it("interactive path with customization, schema and installs", async () => {
    const schema = path.join(work, "s.graphql");
    fs.writeFileSync(schema, VALID_SDL);
    mocks.detect.mockResolvedValue(null);
    // Run from an empty cwd so the scaffold prompt is asked directly.
    const cwd = path.join(work, "cwd");
    fs.mkdirSync(cwd);
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    mocks.prompts.select
      .mockResolvedValueOnce("nuxt")
      .mockResolvedValueOnce("existing")
      .mockResolvedValueOnce("yarn")
      .mockResolvedValueOnce("emerald");
    mocks.prompts.text
      .mockResolvedValueOnce(path.join(work, "i"))
      .mockResolvedValueOnce(schema)
      .mockResolvedValueOnce("Custom Title");
    mocks.prompts.confirm.mockResolvedValue(true);
    expect(await main([])).toBe(0);
    const dir = path.join(work, "i");
    expect(read(dir, "app/app.config.ts")).toContain('"Custom Title"');
    expect(read(dir, "app/app.config.ts")).toContain('"emerald"');
    expect(mocks.spawn).toHaveBeenCalledTimes(6);
  });

  it("interactive docusaurus, example schema, declines everything", async () => {
    vi.spyOn(process, "cwd").mockReturnValue(work);
    mocks.prompts.select
      .mockResolvedValueOnce("docusaurus")
      .mockResolvedValueOnce("example");
    mocks.prompts.text.mockResolvedValueOnce(path.join(work, "x"));
    mocks.prompts.confirm.mockResolvedValue(false);
    expect(await main([])).toBe(0);
    expect(mocks.spawn).toHaveBeenCalledTimes(1); // git --version only
    expect(mocks.prompts.outro).toHaveBeenCalledWith(
      expect.stringContaining("run doc"),
    );
  });

  it("skips the git prompt when git is not installed", async () => {
    spawnResult(
      Object.assign(new Error("spawn git ENOENT"), { code: "ENOENT" }),
    );
    expect(await main([...base("ng"), "--yes", "--no-install"])).toBe(0);
    expect(mocks.prompts.confirm).not.toHaveBeenCalled();
    expect(mocks.prompts.log.info).toHaveBeenCalledWith(
      expect.stringContaining("git not found"),
    );
  });

  describe("optional step failures", () => {
    const outroText = (): string => {
      return mocks.prompts.outro.mock.calls.at(-1)?.[0] as string;
    };
    /** Make spawn fail for commands whose first arg matches `failing`. */
    const failOn = (
      failing: (cmd: string, args: string[]) => boolean,
    ): void => {
      mocks.spawn.mockImplementation((cmd: string, args: string[]) => {
        const proc = new EventEmitter();
        const isProbe = cmd === "git" && args[0] === "rev-parse";
        queueMicrotask(() => {
          return proc.emit("close", isProbe || failing(cmd, args) ? 1 : 0);
        });
        return proc;
      });
    };

    it("install failure is reported and the flow continues", async () => {
      failOn((cmd) => {
        return cmd === "yarn";
      });
      expect(await main([...base("if"), "--yes", "--pm", "yarn"])).toBe(0);
      expect(mocks.prompts.log.error).toHaveBeenCalledWith(
        expect.stringContaining("Install dependencies failed:"),
      );
      expect(mocks.spawn).toHaveBeenCalledWith(
        "git",
        ["init"],
        expect.anything(),
      );
      const outro = outroText();
      expect(outro).toContain("Some steps did not complete:");
      expect(outro).toContain("- Install dependencies:");
      expect(outro).toContain("yarn install");
      expect(outro.indexOf("Some steps")).toBeLessThan(
        outro.indexOf("Next steps:"),
      );
    });

    it("git commit failure lists the git catch-up commands", async () => {
      failOn((cmd, args) => {
        return cmd === "git" && args[0] === "commit";
      });
      expect(await main([...base("gf"), "--yes", "--no-install"])).toBe(0);
      const outro = outroText();
      expect(outro).toContain("- Initialize git repository:");
      expect(outro).toContain("user.name");
      expect(outro).toContain("git init");
      expect(outro).toContain("git add -A");
      expect(outro).toContain('git commit -m "Initial commit"');
    });

    it("already inside a git repository adds no git catch-up", async () => {
      spawnResult(0);
      expect(await main([...base("ig"), "--yes", "--no-install"])).toBe(0);
      const outro = outroText();
      expect(outro).not.toContain("git init");
      expect(outro).not.toContain("Some steps did not complete");
    });

    it("--no-install puts the install command in next steps", async () => {
      expect(
        await main([
          ...base("ni"),
          "--yes",
          "--no-install",
          "--no-git",
          "--pm",
          "pnpm",
        ]),
      ).toBe(0);
      expect(mocks.spawn).not.toHaveBeenCalled();
      expect(outroText()).toContain("pnpm install");
    });

    it("a required step failure aborts with exit 1 and cleans up", async () => {
      // Isolate the staging directory from other test files that create
      // `gqlmd-*` directories in the shared system temp dir concurrently.
      const isolatedTmp = path.join(work, "isolated-tmp");
      fs.mkdirSync(isolatedTmp);
      vi.spyOn(os, "tmpdir").mockReturnValue(isolatedTmp);
      const tempDirs = (): string[] => {
        return fs
          .readdirSync(isolatedTmp)
          .filter((name) => {
            return name.startsWith("gqlmd-");
          })
          .sort();
      };
      const before = tempDirs();
      vi.spyOn(fs, "renameSync").mockImplementation(() => {
        throw new Error("disk exploded");
      });
      vi.spyOn(fs, "cpSync").mockImplementation(() => {
        throw new Error("disk exploded");
      });
      await expect(
        main([...base("rf"), "--yes", "--no-install", "--no-git"]),
      ).rejects.toThrow("disk exploded");
      expect(tempDirs()).toEqual(before);
    });
  });

  it("cancelled customization sub-prompt exits 1", async () => {
    mocks.prompts.select.mockResolvedValueOnce("example");
    mocks.prompts.confirm.mockResolvedValueOnce(true);
    mocks.prompts.text.mockResolvedValue(CANCEL);
    expect(
      await main([...base("c"), "--framework", "nuxt", "--no-install"]),
    ).toBe(1);
  });

  it("cancelled customization confirm exits 1", async () => {
    mocks.prompts.select.mockResolvedValueOnce("example");
    mocks.prompts.confirm.mockResolvedValue(CANCEL);
    expect(await main([...base("cc"), "--framework", "nuxt", "--no-git"])).toBe(
      1,
    );
  });

  it("invalid --pm exits 1", async () => {
    expect(await main(["--pm", "pip", "--yes"])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith(
      expect.stringContaining('Invalid --pm "pip"'),
    );
  });

  it("package manager comes from the user agent before detection", async () => {
    mocks.getUserAgent.mockReturnValue("bun");
    expect(await main([...base("ua"), "--yes", "--no-git"])).toBe(0);
    expect(mocks.spawn).toHaveBeenCalledWith(
      "bun",
      ["install"],
      expect.anything(),
    );
  });

  const dirArg = (): string[] => {
    return ["--dir", path.join(work, "z")];
  };
  it.each([
    [
      "framework",
      () => {
        return [];
      },
      { select: [CANCEL] },
    ],
    [
      "dir",
      () => {
        return ["--framework", "nuxt"];
      },
      { text: [CANCEL] },
    ],
    [
      "schema choice",
      () => {
        return ["--framework", "nuxt", ...dirArg()];
      },
      { select: [CANCEL] },
    ],
    [
      "schema path",
      () => {
        return ["--framework", "nuxt", ...dirArg()];
      },
      { select: ["existing"], text: [CANCEL] },
    ],
    [
      "package manager",
      () => {
        return ["--framework", "nuxt", ...dirArg(), "--example"];
      },
      { select: [CANCEL] },
    ],
  ])(
    "cancel at %s exits 1",
    async (_name, argv, answers: { select?: unknown[]; text?: unknown[] }) => {
      mocks.detect.mockResolvedValue(null);
      for (const v of answers.select ?? []) {
        mocks.prompts.select.mockResolvedValueOnce(v);
      }
      for (const v of answers.text ?? []) {
        mocks.prompts.text.mockResolvedValueOnce(v);
      }
      expect(await main(argv())).toBe(1);
      expect(mocks.prompts.cancel).toHaveBeenCalled();
      expect(fs.existsSync(path.join(work, "z"))).toBe(false);
    },
  );

  it("prompt validators", async () => {
    const cwd = path.join(work, "cwd");
    fs.mkdirSync(cwd);
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    mocks.prompts.select.mockResolvedValueOnce("existing");
    mocks.prompts.text
      .mockResolvedValueOnce(path.join(work, "v"))
      .mockResolvedValueOnce(CANCEL);
    await main(["--framework", "nuxt"]);
    const dirValidate = mocks.prompts.text.mock.calls[0][0].validate;
    expect(dirValidate("")).toBeUndefined();
    expect(dirValidate("x")).toBeUndefined();
    const schemaValidate = mocks.prompts.text.mock.calls[1][0].validate;
    expect(schemaValidate("")).toMatch(/required/);
    expect(schemaValidate(path.join(work, "nope"))).toMatch(/not found/);
    expect(schemaValidate("https://x")).toBeUndefined();
    expect(schemaValidate(work)).toMatch(/is a directory/);
  });

  it("scaffolding into an existing empty dir preserves its inode", async () => {
    const dir = path.join(work, "empty");
    fs.mkdirSync(dir);
    const before = fs.statSync(dir).ino;
    expect(await main(["--dir", dir, ...quiet])).toBe(0);
    expect(fs.statSync(dir).ino).toBe(before);
    expect(fs.existsSync(path.join(dir, "package.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, ".gitignore"))).toBe(true);
  });

  it("--schema pointing at a missing path or a directory exits 1 early", async () => {
    const missing = path.join(work, "nope.graphql");
    expect(await main([...base("m"), ...quiet, "--schema", missing])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith(
      expect.stringContaining("not found"),
    );
    expect(await main([...base("m"), ...quiet, "--schema", work])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith(
      expect.stringContaining("is a directory"),
    );
    expect(fs.existsSync(path.join(work, "m"))).toBe(false);
  });

  it("SDL validation only runs for the default SDL loader", async () => {
    const bad = "type {";
    const sdl = path.join(work, "bad.graphql");
    const json = path.join(work, "bad.json");
    fs.writeFileSync(sdl, bad);
    fs.writeFileSync(json, bad);
    expect(await main([...base("s1"), ...quiet, "--schema", json])).toBe(0);
    expect(mocks.prompts.log.warn).not.toHaveBeenCalled();
    expect(await main([...base("s2"), ...quiet, "--schema", sdl])).toBe(0);
    expect(mocks.prompts.log.warn).toHaveBeenCalledWith(
      expect.stringContaining("did not parse"),
    );
  });

  it("--dir pointing at an existing file exits 1 with a friendly message", async () => {
    const file = path.join(work, "afile");
    fs.writeFileSync(file, "x");
    expect(await main(["--dir", file, "--yes"])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith(
      expect.stringContaining("is a file"),
    );
    expect(read(file)).toBe("x");
  });

  it("github: schema source prints a GITHUB_TOKEN hint in the outro", async () => {
    const ref = "github:owner/repo#main:schema.graphql";
    expect(await main([...base("gh"), ...quiet, "--schema", ref])).toBe(0);
    expect(mocks.prompts.outro).toHaveBeenCalledWith(
      expect.stringContaining("GITHUB_TOKEN"),
    );
    expect(read(work, "gh", "generate-docs.ts")).toContain(
      "process.env.GITHUB_TOKEN",
    );
  });

  it("EXDEV on rename falls back to copy", async () => {
    const real = fs.renameSync;
    vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (
        String(from).includes("gqlmd-") &&
        !String(from).endsWith("gitignore")
      ) {
        throw Object.assign(new Error("exdev"), { code: "EXDEV" });
      }
      return real(from, to);
    });
    expect(await main([...base("e"), ...quiet])).toBe(0);
    expect(fs.existsSync(path.join(work, "e", "package.json"))).toBe(true);
  });

  it("other rename errors propagate; run() reports exit 1", async () => {
    vi.spyOn(fs, "renameSync").mockImplementation(() => {
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    });
    await expect(main([...base("f"), ...quiet])).rejects.toThrow("denied");
    expect(await run([...base("f"), ...quiet])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith("denied");
  });

  it("run() passes through success", async () => {
    expect(await run([...base("ok"), ...quiet])).toBe(0);
  });

  it("invalid --framework exits 1", async () => {
    expect(await main(["--framework", "vue", "--yes"])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith(
      expect.stringContaining('Invalid --framework "vue"'),
    );
  });

  it("non-empty target dir exits 1 and is left untouched", async () => {
    const dir = path.join(work, "full");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, "keep.txt"), "x");
    expect(await main(["--dir", dir, "--yes", "--new"])).toBe(1);
    expect(mocks.prompts.log.error).toHaveBeenCalledWith(
      expect.stringContaining("--new never writes into an existing project"),
    );
    expect(read(dir, "keep.txt")).toBe("x");
  });

  it("template drift (no match) throws and cleans up", async () => {
    const schema = path.join(work, "s.gql");
    fs.writeFileSync(schema, VALID_SDL);
    const orig = fs.readFileSync;
    vi.spyOn(fs, "readFileSync").mockImplementation(((
      p: fs.PathOrFileDescriptor,
      enc?: BufferEncoding,
    ) => {
      const out = orig(p, enc);
      return String(p).endsWith("generate-docs.ts") && typeof out === "string"
        ? "// drifted"
        : out;
    }) as never);
    await expect(
      main([...base("t"), ...quiet, "--schema", schema]),
    ).rejects.toThrow(/nothing matched/);
    expect(fs.existsSync(path.join(work, "t"))).toBe(false);
  });
});
