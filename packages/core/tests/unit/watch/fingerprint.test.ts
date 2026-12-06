import { fingerprintConfig } from "../../../src/watch/fingerprint";

describe("fingerprintConfig", () => {
  test("is independent of key order", () => {
    expect(fingerprintConfig({ a: 1, b: { c: 2, d: 3 } })).toBe(
      fingerprintConfig({ b: { d: 3, c: 2 }, a: 1 }),
    );
  });

  test("changes when a value changes", () => {
    expect(fingerprintConfig({ a: 1 })).not.toBe(fingerprintConfig({ a: 2 }));
  });

  test("keeps array order significant", () => {
    expect(fingerprintConfig({ a: [1, 2] })).not.toBe(
      fingerprintConfig({ a: [2, 1] }),
    );
  });

  test("marks functions without hashing their body", () => {
    expect(
      fingerprintConfig({
        f: () => {
          return 1;
        },
      }),
    ).toBe(
      fingerprintConfig({
        f: () => {
          return 2;
        },
      }),
    );
    expect(
      fingerprintConfig({
        f: () => {
          return 1;
        },
      }),
    ).toBe(fingerprintConfig({ f: "<fn>" }));
  });

  test("ignores the telemetry context and undefined values", () => {
    expect(fingerprintConfig({ a: 1, telemetryContext: { x: 1 } })).toBe(
      fingerprintConfig({ a: 1, b: undefined }),
    );
  });

  test("survives circular references and exotic values", () => {
    const circular: Record<string, unknown> = { s: Symbol("x"), n: 1n };
    circular.self = circular;
    expect(fingerprintConfig(circular)).toMatch(/^[0-9a-f]{64}$/);
    expect(fingerprintConfig(undefined)).toMatch(/^[0-9a-f]{64}$/);
  });
});
