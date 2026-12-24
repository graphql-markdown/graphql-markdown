import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/** True when an `<a>` opens before the previous one is closed. */
const hasNestedLink = (html: string): boolean => {
  let depth = 0;
  return [...html.matchAll(/<(\/?)a[\s>]/g)].some(([, closing]) => {
    depth += closing ? -1 : 1;
    return depth > 1;
  });
};

/** The generated HTML files under `dir` that hold nested links. */
export const pagesWithNestedLinks = async (dir: string): Promise<string[]> => {
  const files = await readdir(dir, { recursive: true });
  const pages = files.filter((file) => {
    return file.endsWith(".html");
  });
  const nested = await Promise.all(
    pages.map(async (page) => {
      return hasNestedLink(await readFile(join(dir, page), "utf-8"));
    }),
  );
  return pages.filter((_, index) => {
    return nested[index];
  });
};
