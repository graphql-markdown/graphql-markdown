/** Link checker for the pages of a generated documentation. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Lists the links of the pages in `outputDir` and those matching no written page.
 * Anchors are ignored.
 *
 * @param outputDir - Folder of the generated documentation
 * @param basePath - URL path the folder is published at, e.g. `/schema/`
 * @returns The linked pages and the dead ones, as paths relative to `basePath`
 */
export const checkPageLinks = (
  outputDir: string,
  basePath: string,
): { links: string[]; deadLinks: string[] } => {
  const pages = readdirSync(outputDir, { recursive: true, encoding: "utf8" })
    .filter((file) => {
      return file.endsWith(".md");
    })
    .map((file) => {
      return file.replaceAll("\\", "/").slice(0, -".md".length);
    });
  const links = pages.flatMap((page) => {
    const content = readFileSync(join(outputDir, `${page}.md`), "utf8");
    return [...content.matchAll(/\]\((\/[^)#]+)/g)]
      .map(([, link]) => {
        return link;
      })
      .filter((link) => {
        return link.startsWith(basePath);
      })
      .map((link) => {
        return link.slice(basePath.length);
      });
  });

  return {
    links,
    deadLinks: links.filter((link) => {
      return !pages.includes(link);
    }),
  };
};
