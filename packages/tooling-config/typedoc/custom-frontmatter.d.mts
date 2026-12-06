import type { MarkdownApplication } from "typedoc-plugin-markdown";

/** Register the frontmatter BEGIN hook that sets page titles and the project sidebar position. */
export function load(app: MarkdownApplication): void;
