import type { Poller } from "../../../src/watch/poller";
import { leasePoller } from "../../../src/watch/poller-registry";

const fakePoller = (): Poller & {
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
} => {
  return { pause: vi.fn(), resume: vi.fn(), close: vi.fn() };
};

describe("leasePoller", () => {
  test("creates the poller once per key and notifies every listener", () => {
    const poller = fakePoller();
    let notify!: (schema: never) => void;
    const create = vi.fn((callback: typeof notify) => {
      notify = callback;
      return poller;
    });
    const a = vi.fn();
    const b = vi.fn();
    const leaseA = leasePoller("key-notify", create, a);
    const leaseB = leasePoller("key-notify", create, b);

    notify("schema" as never);

    expect(create).toHaveBeenCalledTimes(1);
    expect(a).toHaveBeenCalledWith("schema");
    expect(b).toHaveBeenCalledWith("schema");
    leaseA.release();
    leaseB.release();
  });

  test("pauses until every holder resumed, and closes with the last lease", () => {
    const poller = fakePoller();
    const create = vi.fn(() => {
      return poller;
    });
    const leaseA = leasePoller("key-pause", create, vi.fn());
    const leaseB = leasePoller("key-pause", create, vi.fn());

    leaseA.pause();
    leaseB.pause();
    leaseA.pause();
    expect(poller.pause).toHaveBeenCalledTimes(1);
    leaseA.resume();
    expect(poller.resume).not.toHaveBeenCalled();
    leaseB.resume();
    expect(poller.resume).toHaveBeenCalledTimes(1);

    leaseA.release();
    expect(poller.close).not.toHaveBeenCalled();
    leaseB.release();
    leaseB.release();
    expect(poller.close).toHaveBeenCalledTimes(1);
  });

  test("a new poller is created once the previous one closed", () => {
    const create = vi.fn(() => {
      return fakePoller();
    });
    leasePoller("key-reopen", create, vi.fn()).release();
    leasePoller("key-reopen", create, vi.fn()).release();

    expect(create).toHaveBeenCalledTimes(2);
  });
});
