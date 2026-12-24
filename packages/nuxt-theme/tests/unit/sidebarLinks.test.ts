import { describe, it, expect } from "vitest";
import { isFollowedLink } from "../../app/utils/sidebar-links";

/** A click on an element that does, or does not, sit inside a link. */
const click = (insideLink: boolean, keys: Partial<MouseEvent> = {}) => {
  const target = {
    closest: (selector: string) => {
      return insideLink && selector === "a[href]" ? {} : null;
    },
  };
  return { target, ...keys } as unknown as MouseEvent;
};

describe("isFollowedLink", () => {
  it("is true for a click on a link, whatever it points to", () => {
    expect(isFollowedLink(click(true))).toBe(true);
  });

  it("is false for a click elsewhere, such as a group toggle", () => {
    expect(isFollowedLink(click(false))).toBe(false);
  });

  it("is false when the link opens in another tab or window", () => {
    expect(isFollowedLink(click(true, { metaKey: true }))).toBe(false);
    expect(isFollowedLink(click(true, { ctrlKey: true }))).toBe(false);
    expect(isFollowedLink(click(true, { shiftKey: true }))).toBe(false);
    // Alt-click downloads the target instead of following it.
    expect(isFollowedLink(click(true, { altKey: true }))).toBe(false);
  });
});
