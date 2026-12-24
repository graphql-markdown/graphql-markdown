/**
 * Whether a click follows a link in this tab. Judged from the click itself
 * because a same-page `#anchor` link leaves the route path unchanged.
 */
export const isFollowedLink = (event: MouseEvent): boolean => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  return Boolean((event.target as Element | null)?.closest("a[href]"));
};
