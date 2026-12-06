import { buildSchema } from "graphql";

import { createPoller } from "../../../src/watch/poller";

const schemaA = buildSchema("type Query { a: String }");
const schemaB = buildSchema("type Query { b: String }");
const hash = (schema: unknown): string => {
  return String(schema);
};
const pointers = [{ kind: "url" as const, pointer: "https://x.test/graphql" }];
const noJitter = (): number => {
  return 0.5;
};

describe("createPoller", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("rejects intervals below 20 seconds", () => {
    expect(() => {
      return createPoller({
        pointers,
        intervalSec: 19,
        load: vi.fn(),
        hash,
        onChange: vi.fn(),
      });
    }).toThrow(/at least 20/);
  });

  test("raises the interval for github pointers and notices once", async () => {
    const onNotice = vi.fn();
    const load = vi.fn().mockResolvedValue(schemaA);
    const poller = createPoller({
      pointers: [{ kind: "github", pointer: "github:o/r#main:s.graphql" }],
      intervalSec: 30,
      load,
      hash,
      onChange: vi.fn(),
      onNotice,
    });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(onNotice).toHaveBeenCalledTimes(1);
    poller.close();
  });

  test("records the first hash and calls onChange only on difference", async () => {
    const onChange = vi.fn();
    const load = vi
      .fn()
      .mockResolvedValueOnce(schemaA)
      .mockResolvedValueOnce(schemaA)
      .mockResolvedValue(schemaB);
    const poller = createPoller({
      pointers,
      intervalSec: 20,
      load,
      hash: (s) => {
        return s === schemaA ? "a" : "b";
      },
      onChange,
    });
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onChange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onChange).toHaveBeenCalledWith(schemaB);
    poller.close();
  });

  test("compares the first poll with initialHash", async () => {
    const onChange = vi.fn();
    const poller = createPoller({
      pointers,
      intervalSec: 20,
      load: vi.fn().mockResolvedValue(schemaB),
      hash: (s) => {
        return s === schemaA ? "a" : "b";
      },
      initialHash: "a",
      onChange,
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(schemaB);
    poller.close();
  });

  test("backs off with jitter, reports transitions once and resets", async () => {
    const onStateChange = vi.fn();
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error("HTTP 403 Forbidden"))
      .mockRejectedValueOnce(new Error("again"))
      .mockResolvedValue(schemaA);
    const poller = createPoller({
      pointers,
      intervalSec: 20,
      load,
      hash,
      onChange: vi.fn(),
      onStateChange,
      random: noJitter,
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith("down", expect.any(Error), {
      hint: "auth",
      gitHost: false,
    });
    // next delay: 20 s * 2 = 40 s
    await vi.advanceTimersByTimeAsync(39_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(2);
    expect(onStateChange).toHaveBeenCalledTimes(1);
    // then 20 s * 4 = 80 s
    await vi.advanceTimersByTimeAsync(80_000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(onStateChange).toHaveBeenLastCalledWith("up");
    // back to the base interval
    await vi.advanceTimersByTimeAsync(20_000);
    expect(load).toHaveBeenCalledTimes(4);
    poller.close();
  });

  test("never retries a failure sooner than a long interval", async () => {
    const load = vi.fn().mockRejectedValue(new Error("down"));
    const poller = createPoller({
      pointers,
      intervalSec: 600,
      load,
      hash,
      onChange: vi.fn(),
      random: () => {
        return 0;
      },
    });
    await vi.advanceTimersByTimeAsync(600_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(599_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(2);
    poller.close();
  });

  test.each([
    {
      name: "a 404 on a URL means a wrong address",
      kind: "url" as const,
      error: new Error("HTTP 404 Not Found"),
      info: { hint: "not-found", gitHost: false },
    },
    {
      name: "a 404 on github: may also mean no access",
      kind: "github" as const,
      error: new Error("Response 404"),
      info: { hint: "not-found", gitHost: true },
    },
    {
      name: "a status field wins over the message",
      kind: "url" as const,
      error: Object.assign(new Error("404 in some text"), { status: 401 }),
      info: { hint: "auth", gitHost: false },
    },
    {
      name: "other statuses get no hint",
      kind: "url" as const,
      error: Object.assign(new Error("HTTP 500"), { statusCode: 500 }),
      info: { gitHost: false },
    },
  ])("$name", async ({ kind, error, info }) => {
    const onStateChange = vi.fn();
    const poller = createPoller({
      pointers: [{ kind, pointer: "x" }],
      intervalSec: 60,
      load: vi.fn().mockRejectedValue(error),
      hash,
      onChange: vi.fn(),
      onStateChange,
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onStateChange).toHaveBeenCalledExactlyOnceWith("down", error, info);
    poller.close();
  });

  test("keeps jitter within 20 percent and caps at 300 seconds", async () => {
    const load = vi.fn().mockRejectedValue(new Error("down"));
    const poller = createPoller({
      pointers,
      intervalSec: 200,
      load,
      hash,
      onChange: vi.fn(),
      random: () => {
        return 1;
      },
    });
    await vi.advanceTimersByTimeAsync(200_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(299_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(2);
    poller.close();
  });

  test("honours retryAfterSec", async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(
        Object.assign(new Error("429"), { retryAfterSec: 120 }),
      )
      .mockResolvedValue(schemaA);
    const poller = createPoller({
      pointers,
      intervalSec: 20,
      load,
      hash,
      onChange: vi.fn(),
      random: noJitter,
    });
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(119_000);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(2);
    poller.close();
  });

  test("times out a hanging load", async () => {
    const onStateChange = vi.fn();
    const load = vi.fn(async () => {
      return new Promise<never>(() => {
        return undefined;
      });
    });
    const poller = createPoller({
      pointers,
      intervalSec: 20,
      load,
      hash,
      onChange: vi.fn(),
      onStateChange,
      timeoutMs: 5000,
    });
    await vi.advanceTimersByTimeAsync(25_000);
    expect(onStateChange).toHaveBeenCalledWith("down", expect.any(Error), {
      gitHost: false,
    });
    poller.close();
  });

  test("pause stops ticks and resume restarts them", async () => {
    const load = vi.fn().mockResolvedValue(schemaA);
    const poller = createPoller({
      pointers,
      intervalSec: 20,
      load,
      hash,
      onChange: vi.fn(),
    });
    poller.pause();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load).not.toHaveBeenCalled();
    poller.resume();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(load).toHaveBeenCalledTimes(1);
    poller.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
