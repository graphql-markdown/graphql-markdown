import { describe, it, expect } from "vitest";
import { shouldCloseSidebar } from "../../app/utils/sidebar-links";

/** A click on an element that does, or does not, sit inside a link. */
const click = (insideLink: boolean, keys: Partial<MouseEvent> = {}) => {
  const target = {
    closest: (selector: string) => {
      return insideLink && selector === "a[href]" ? {} : null;
    },
  };
  return { target, ...keys } as unknown as MouseEvent;
};

describe("shouldCloseSidebar", () => {
  it.each([
    { layout: "slide-over", isColumn: false, insideLink: true, closes: true },
    { layout: "slide-over", isColumn: false, insideLink: false, closes: false },
    { layout: "column", isColumn: true, insideLink: true, closes: false },
    { layout: "column", isColumn: true, insideLink: false, closes: false },
  ])(
    "$layout, click on a link: $insideLink, closes: $closes",
    ({ isColumn, insideLink, closes }) => {
      expect(shouldCloseSidebar(click(insideLink), isColumn)).toBe(closes);
    },
  );

  it.each(["metaKey", "ctrlKey", "shiftKey", "altKey"])(
    "stays open on a link clicked with %s, which does not follow it here",
    (key) => {
      expect(shouldCloseSidebar(click(true, { [key]: true }), false)).toBe(
        false,
      );
    },
  );
});
