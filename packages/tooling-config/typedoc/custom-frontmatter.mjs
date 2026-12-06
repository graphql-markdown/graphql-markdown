// @ts-check

import path from "node:path/posix";
import { ReflectionKind } from "typedoc";
import { MarkdownPageEvent } from "typedoc-plugin-markdown";

/** Sidebar position of the root project page, so it sorts first. */
const PROJECT_SIDEBAR_POSITION = 1;

/**
 * @param {import('typedoc-plugin-markdown').MarkdownPageEvent} event
 * @param {ReflectionKind} kind
 */
function isReflectionOfKind(event, kind) {
  return event.isReflectionEvent() && event.model.kind === kind;
}

/** Package modules keep their full name; every other page uses its basename. */
function pageTitle(
  /** @type {import('typedoc-plugin-markdown').MarkdownPageEvent} */ event,
) {
  const isPackageModule =
    isReflectionOfKind(event, ReflectionKind.Module) &&
    event.model.parent?.kind === ReflectionKind.Project;
  return isPackageModule ? event.model.name : path.basename(event.model?.name);
}

/**
 * Compatibility hook for the root TypeDoc pipeline.
 *
 * typedoc-plugin-frontmatter provides the active behavior; this plugin keeps
 * the existing extension point in place after moving tooling files.
 *
 * @param {import('typedoc-plugin-markdown').MarkdownApplication} app
 */
export function load(app) {
  // Listen to PREPARE_FRONTMATTER event
  app.renderer.on(MarkdownPageEvent.BEGIN, (event) => {
    // Update event.frontmatter object using information from the page model as JSON
    event.frontmatter = {
      // add a title
      title: pageTitle(event),
      // add sidebar position for root project page
      ...(isReflectionOfKind(event, ReflectionKind.Project) && {
        sidebar_position: PROJECT_SIDEBAR_POSITION,
      }),
      // spread the existing frontmatter
      ...event.frontmatter,
    };
  });
}
