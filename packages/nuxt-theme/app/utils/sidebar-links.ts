/**
 * Whether a click follows a link in this tab. Judged from the click itself
 * because a same-page `#anchor` link leaves the route path unchanged.
 */
const isFollowedLink = (event: MouseEvent): boolean => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  return Boolean((event.target as Element | null)?.closest("a[href]"));
};

/**
 * Whether a click in the sidebar closes it: only the slide-over, which covers
 * the page, closes on a followed link. The column stays open.
 */
export const shouldCloseSidebar = (
  event: MouseEvent,
  isColumn: boolean,
): boolean => {
  return !isColumn && isFollowedLink(event);
};
