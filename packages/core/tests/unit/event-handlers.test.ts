import { getEvents, resetEvents } from "../../src/event-emitter";
import { registerMDXEventHandlers } from "../../src/event-handlers";

/** Same literal the formatters package sets on its deprecated alias. */
const DEPRECATED_ALIAS_OF = "transformRenderedPageAlias";

const createAlias = (transform: unknown) => {
  return Object.assign(async () => {}, { [DEPRECATED_ALIAS_OF]: transform });
};

describe("registerMDXEventHandlers deprecated alias", () => {
  afterEach(() => {
    resetEvents();
  });

  it("skips the alias when the module exports the matching transformRenderedPage", () => {
    const transformRenderedPage = (content: string) => {
      return content;
    };
    registerMDXEventHandlers({
      transformRenderedPage,
      afterRenderTypeEntitiesHook: createAlias(transformRenderedPage),
    });

    expect(getEvents().listenerCount("render:afterRenderTypeEntities")).toBe(0);
  });

  it("skips the alias when the match is on the default export", () => {
    const transformRenderedPage = (content: string) => {
      return content;
    };
    registerMDXEventHandlers({
      default: {
        transformRenderedPage,
        afterRenderTypeEntitiesHook: createAlias(transformRenderedPage),
      },
    });

    expect(getEvents().listenerCount("render:afterRenderTypeEntities")).toBe(0);
  });

  it("registers the alias when the module has no matching transformRenderedPage", () => {
    registerMDXEventHandlers({
      afterRenderTypeEntitiesHook: createAlias((content: string) => {
        return content;
      }),
    });

    expect(getEvents().listenerCount("render:afterRenderTypeEntities")).toBe(1);
  });

  it("registers the alias when the module's transformRenderedPage differs", () => {
    registerMDXEventHandlers({
      transformRenderedPage: (content: string) => {
        return content;
      },
      afterRenderTypeEntitiesHook: createAlias((content: string) => {
        return content;
      }),
    });

    expect(getEvents().listenerCount("render:afterRenderTypeEntities")).toBe(1);
  });
});
