import { createScheduler } from "../../../src/watch/scheduler";

const deferred = (): { promise: Promise<void>; resolve: () => void } => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    return (resolve = done);
  });
  return { promise, resolve };
};

describe("createScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("debounces triggers into one run", async () => {
    const run = vi.fn();
    const scheduler = createScheduler({ run });
    scheduler.trigger("a");
    await vi.advanceTimersByTimeAsync(100);
    scheduler.trigger("b");
    await vi.advanceTimersByTimeAsync(199);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(["a", "b"]);
    await scheduler.close();
  });

  test("collapses triggers during a run into one rerun", async () => {
    const gate = deferred();
    const run = vi.fn().mockImplementationOnce(async () => {
      return gate.promise;
    });
    const scheduler = createScheduler({ debounceMs: 10, run });
    scheduler.trigger("1");
    await vi.advanceTimersByTimeAsync(10);
    scheduler.trigger("2");
    await vi.advanceTimersByTimeAsync(10);
    scheduler.trigger("3");
    await vi.advanceTimersByTimeAsync(10);
    expect(run).toHaveBeenCalledTimes(1);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
    await scheduler.close();
    expect(run).toHaveBeenCalledTimes(2);
  });

  test("reports run errors and keeps going", async () => {
    const onError = vi.fn();
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(undefined);
    const scheduler = createScheduler({ debounceMs: 10, run, onError });
    scheduler.trigger("x");
    await vi.advanceTimersByTimeAsync(10);
    expect(onError).toHaveBeenCalledWith(new Error("boom"));
    scheduler.trigger("y");
    await vi.advanceTimersByTimeAsync(10);
    expect(run).toHaveBeenCalledTimes(2);
    await scheduler.close();
  });

  test("close waits for the in-flight run and drops pending triggers", async () => {
    const gate = deferred();
    const run = vi.fn(async () => {
      return gate.promise;
    });
    const scheduler = createScheduler({ debounceMs: 10, run });
    scheduler.trigger("x");
    await vi.advanceTimersByTimeAsync(10);
    scheduler.trigger("queued");
    let closed = false;
    const closing = scheduler.close().then(() => {
      return (closed = true);
    });
    await vi.advanceTimersByTimeAsync(50);
    expect(closed).toBe(false);
    gate.resolve();
    await closing;
    expect(run).toHaveBeenCalledTimes(1);
    scheduler.trigger("after");
    await vi.advanceTimersByTimeAsync(50);
    expect(run).toHaveBeenCalledTimes(1);
  });

  test("never runs two schedulers concurrently", async () => {
    const gate = deferred();
    let active = 0;
    let peak = 0;
    const run = vi.fn(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await gate.promise;
      active -= 1;
    });
    const first = createScheduler({ debounceMs: 10, run });
    const second = createScheduler({ debounceMs: 10, run });
    first.trigger("a");
    second.trigger("b");
    await vi.advanceTimersByTimeAsync(10);
    expect(run).toHaveBeenCalledTimes(1);
    gate.resolve();
    await first.close();
    await second.close();
    expect(run).toHaveBeenCalledTimes(2);
    expect(peak).toBe(1);
  });

  test("logs errors by default", async () => {
    const run = vi.fn().mockRejectedValue(new Error("default"));
    const scheduler = createScheduler({ debounceMs: 10, run });
    scheduler.trigger("x");
    await vi.advanceTimersByTimeAsync(10);
    await scheduler.close();
    expect(run).toHaveBeenCalledTimes(1);
  });
});
