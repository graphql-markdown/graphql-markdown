import { createLimiter } from "../../../src/render/helpers";

const deferred = <T = void>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const tick = async () => {
  return new Promise((resolve) => {
    return setTimeout(resolve, 0);
  });
};

describe("createLimiter", () => {
  test("runs at most max tasks at once and resolves all in order", async () => {
    expect.assertions(4);

    const limit = createLimiter(2);
    const gates = Array.from({ length: 5 }, () => {
      return deferred();
    });
    const started: number[] = [];
    const done: number[] = [];
    let running = 0;
    let peak = 0;

    const results = gates.map(async (gate, index) => {
      return limit(async () => {
        started.push(index);
        running++;
        peak = Math.max(peak, running);
        await gate.promise;
        running--;
        done.push(index);
        return index;
      });
    });

    await tick();
    expect(started).toStrictEqual([0, 1]);

    for (const gate of gates) {
      gate.resolve();
      await tick();
    }

    await expect(Promise.all(results)).resolves.toStrictEqual([0, 1, 2, 3, 4]);
    expect(done).toStrictEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(2);
  });

  test("frees the slot when a task rejects", async () => {
    expect.assertions(2);

    const limit = createLimiter(1);
    const first = deferred();
    const failing = limit(async () => {
      return first.promise;
    });
    const next = limit(async () => {
      return "ok";
    });

    first.reject(new Error("boom"));

    await expect(failing).rejects.toThrow("boom");
    await expect(next).resolves.toBe("ok");
  });

  test("hands the slot to a waiter before a new caller can take it", async () => {
    expect.assertions(2);

    const limit = createLimiter(1);
    const gateA = deferred();
    const gateB = deferred();
    const order: string[] = [];
    let running = 0;
    let peak = 0;
    const run = async (name: string, gate: Promise<void>) => {
      return limit(async () => {
        order.push(name);
        running++;
        peak = Math.max(peak, running);
        await gate;
        running--;
      });
    };

    const a = run("A", gateA.promise);
    const b = run("B", gateB.promise);
    await tick();

    gateA.resolve();
    const c = run("C", Promise.resolve());
    gateB.resolve();
    await Promise.all([a, b, c]);

    expect(peak).toBe(1);
    expect(order).toStrictEqual(["A", "B", "C"]);
  });
});
