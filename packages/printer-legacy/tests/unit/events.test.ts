import { EventEmitter } from "node:events";

import { PrintCodeEvent, PrintTypeEvent } from "../../src/events";

const PrintTypeEvents = {
  BEFORE_PRINT_TYPE: "print:beforePrintType",
  AFTER_PRINT_CODE: "print:afterPrintCode",
  AFTER_PRINT_TYPE: "print:afterPrintType",
} as const;

describe("events", () => {
  describe("PrintCodeEvent", () => {
    const mockOptions = { basePath: "/docs" } as any;

    it("should store data and initial output", () => {
      const event = new PrintCodeEvent(
        {
          type: { name: "User" },
          typeName: "user",
          options: mockOptions,
        },
        "```graphql\ntype User { }\n```",
      );

      expect(event.data.type).toEqual({ name: "User" });
      expect(event.data.typeName).toBe("user");
      expect(event.data.options).toBe(mockOptions);
      expect(event.output).toBe("```graphql\ntype User { }\n```");
    });

    it("should allow output to be modified", () => {
      const event = new PrintCodeEvent(
        {
          type: { name: "User" },
          typeName: "user",
          options: mockOptions,
        },
        "original output",
      );

      event.output = "modified output";

      expect(event.output).toBe("modified output");
    });

    it("should be cancellable by default", () => {
      const event = new PrintCodeEvent(
        {
          type: { name: "User" },
          typeName: "user",
          options: mockOptions,
        },
        "",
      );

      event.preventDefault();

      expect(event.defaultPrevented).toBe(true);
    });

    it("should support stopPropagation", () => {
      const event = new PrintCodeEvent(
        {
          type: { name: "User" },
          typeName: "user",
          options: mockOptions,
        },
        "",
      );

      event.stopPropagation();

      expect(event.propagationStopped).toBe(true);
    });

    it("should work with event emitter to modify output", () => {
      const events = new EventEmitter();

      events.on(PrintTypeEvents.AFTER_PRINT_CODE, (event: PrintCodeEvent) => {
        event.output = `# Modified\n${event.output}`;
      });

      const event = new PrintCodeEvent(
        {
          type: { name: "User" },
          typeName: "user",
          options: mockOptions,
        },
        "original",
      );
      events.emit(PrintTypeEvents.AFTER_PRINT_CODE, event);

      expect(event.output).toBe("# Modified\noriginal");
    });

    it("should allow multiple handlers to chain modifications", () => {
      const events = new EventEmitter();

      events.on(PrintTypeEvents.AFTER_PRINT_CODE, (event: PrintCodeEvent) => {
        event.output = `[prefix]${event.output}`;
      });
      events.on(PrintTypeEvents.AFTER_PRINT_CODE, (event: PrintCodeEvent) => {
        event.output = `${event.output}[suffix]`;
      });

      const event = new PrintCodeEvent(
        {
          type: { name: "User" },
          typeName: "user",
          options: mockOptions,
        },
        "content",
      );
      events.emit(PrintTypeEvents.AFTER_PRINT_CODE, event);

      expect(event.output).toBe("[prefix]content[suffix]");
    });
  });

  describe("PrintTypeEvent", () => {
    const mockOptions = { basePath: "/docs" } as any;

    it("should store data and initial output", () => {
      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: "user",
          options: mockOptions,
        },
        "# User\n\nA user type" as any,
      );

      expect(event.data.type).toEqual({ name: "User" });
      expect(event.data.name).toBe("user");
      expect(event.data.options).toBe(mockOptions);
      expect(event.output).toBe("# User\n\nA user type");
    });

    it("should allow output to be modified", () => {
      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: "user",
          options: mockOptions,
        },
        "original" as any,
      );

      event.output = "modified" as any;

      expect(event.output).toBe("modified");
    });

    it("should allow undefined output", () => {
      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: "user",
          options: mockOptions,
        },
        undefined,
      );

      expect(event.output).toBeUndefined();
    });

    it("should allow null name", () => {
      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: null,
          options: mockOptions,
        },
        undefined,
      );

      expect(event.data.name).toBeNull();
    });

    it("should be cancellable by default", () => {
      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: "user",
          options: mockOptions,
        },
        undefined,
      );

      event.preventDefault();

      expect(event.defaultPrevented).toBe(true);
    });

    it("should work with event emitter to modify output", () => {
      const events = new EventEmitter();

      events.on(PrintTypeEvents.AFTER_PRINT_TYPE, (event: PrintTypeEvent) => {
        if (event.output) {
          event.output = `${event.output}\n\n---\nFooter` as any;
        }
      });

      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: "user",
          options: mockOptions,
        },
        "# User" as any,
      );
      events.emit(PrintTypeEvents.AFTER_PRINT_TYPE, event);

      expect(event.output).toBe("# User\n\n---\nFooter");
    });

    it("should allow handler to replace output entirely", () => {
      const events = new EventEmitter();

      events.on(PrintTypeEvents.BEFORE_PRINT_TYPE, (event: PrintTypeEvent) => {
        event.output = "Custom documentation" as any;
        event.preventDefault();
      });

      const event = new PrintTypeEvent(
        {
          type: { name: "User" },
          name: "user",
          options: mockOptions,
        },
        undefined,
      );
      events.emit(PrintTypeEvents.BEFORE_PRINT_TYPE, event);

      expect(event.output).toBe("Custom documentation");
      expect(event.defaultPrevented).toBe(true);
    });
  });
});
