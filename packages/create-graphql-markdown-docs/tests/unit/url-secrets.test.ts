import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { formatMigration, readSource } from "../../lib/migrate/index.mjs";
import { toEnvSchema, toEnvUrl } from "../../lib/migrate/url-secrets.mjs";

describe("toEnvUrl", () => {
  it("moves userinfo to environment variables", () => {
    const result = toEnvUrl("https://user:PASSWORD@api.example.com/graphql");
    expect(result.value).toBe(
      "https://${GQLMD_URL_USER}:${GQLMD_URL_PASSWORD}@api.example.com/graphql",
    );
    expect(result.envVars).toEqual(["GQLMD_URL_USER", "GQLMD_URL_PASSWORD"]);
    expect(result.value).not.toContain("PASSWORD@");
  });

  it("replaces query parameter values", () => {
    const result = toEnvUrl(
      "https://api.example.com/graphql?access_token=URLSECRET&flag&x-y=1#top",
    );
    expect(result.value).toBe(
      "https://api.example.com/graphql?access_token=${GQLMD_URL_ACCESS_TOKEN}&${GQLMD_URL_TOKEN}&x-y=${GQLMD_URL_X_Y}#top",
    );
    expect(result.envVars).toEqual([
      "GQLMD_URL_ACCESS_TOKEN",
      "GQLMD_URL_TOKEN",
      "GQLMD_URL_X_Y",
    ]);
  });

  it("suffixes colliding names", () => {
    const result = toEnvUrl("https://a.example.com/?x-y=1&x_y=2");
    expect(result.envVars).toEqual(["GQLMD_URL_X_Y", "GQLMD_URL_X_Y_2"]);
  });

  it("leaves plain URLs and files unchanged", () => {
    for (const entry of [
      "https://api.example.com/graphql",
      "http://localhost:4000/graphql",
      "./schema.graphql",
    ]) {
      expect(toEnvUrl(entry)).toEqual({ value: entry, envVars: [] });
    }
  });

  it("keeps existing references", () => {
    const entry = "https://api.example.com/graphql?token=${MY_TOKEN}";
    expect(toEnvUrl(entry)).toEqual({ value: entry, envVars: [] });
  });
});

describe("toEnvSchema", () => {
  it("shares names across entries", () => {
    const result = toEnvSchema([
      "https://a.example.com/?token=1",
      "https://b.example.com/?token=2",
    ]);
    expect(result.envVars).toEqual(["GQLMD_URL_TOKEN", "GQLMD_URL_TOKEN_2"]); // ggignore: variable names, not secrets
  });
});

describe("readSource with a secret URL", () => {
  it("masks the secrets in the source and the summary", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gqlmd-url-"));
    fs.writeFileSync(
      path.join(dir, "spectaql.yml"),
      "introspection:\n  url: https://user:PASSWORD@api.example.com/graphql?access_token=URLSECRET\n",
    );
    const source = await readSource("spectaql", dir);
    const summary = formatMigration(source, source.urlEnvVars, "npm");
    const printed = JSON.stringify(source) + summary;
    expect(printed).not.toContain("user:PASSWORD");
    expect(printed).not.toContain("URLSECRET");
    expect(source.urlEnvVars).toEqual([
      "GQLMD_URL_USER",
      "GQLMD_URL_PASSWORD",
      "GQLMD_URL_ACCESS_TOKEN",
    ]);
    expect(summary).toContain("GQLMD_URL_ACCESS_TOKEN");
    expect(source.warnings.join()).toContain("GQLMD_URL_USER");
  });
});
