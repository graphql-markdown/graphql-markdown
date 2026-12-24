const withoutTrailingSlash = (path: string): string => {
  return path.replace(/\/$/, "");
};

/**
 * Whether the route is the single-page reference itself, the only page where a
 * bare `#anchor` link reaches an entry. Both paths exclude `app.baseURL`.
 */
export const isSinglePageRoute = (
  routePath: string,
  baseURLPath: string,
): boolean => {
  return withoutTrailingSlash(routePath) === withoutTrailingSlash(baseURLPath);
};
