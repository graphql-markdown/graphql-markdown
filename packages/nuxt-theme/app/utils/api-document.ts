import {
  childrenOf,
  findByClass,
  hasClass,
  isElement,
  nodeClasses,
  nodeText,
  type MdcElement,
  type MdcNode,
} from "~/utils/mdc";
import {
  CHANGE_BADGES,
  CHANGE_BADGE_CLASS_PREFIX,
  type ChangeBadge,
} from "~/utils/leaf-badge";

/**
 * Reading the generated GraphQL reference: the queries and transforms that turn
 * one `graphql-markdown` page into the parts the reference layout renders.
 */

const SCHEMA_KIND_LABELS: Record<string, string> = {
  directives: "DIRECTIVE",
  mutations: "MUTATION",
  subscriptions: "SUBSCRIPTION",
  queries: "QUERY",
  objects: "OBJECT",
  scalars: "SCALAR",
  enums: "ENUM",
  unions: "UNION",
  inputs: "INPUT",
  interfaces: "INTERFACE",
};

/** Categories whose pages document an operation rather than a schema type. */
const OPERATION_CATEGORIES = new Set(["queries", "mutations", "subscriptions"]);

export const isOperationCategory = (category?: string): boolean => {
  return Boolean(category && OPERATION_CATEGORIES.has(category));
};

/** Badge for a page's schema kind, taken from its category path segment. */
export const schemaKindLabel = (category?: string): string => {
  return category
    ? (SCHEMA_KIND_LABELS[category] ?? category.toUpperCase())
    : "GRAPHQL";
};

/** `create-project` → `Create Project`, for path segments used as labels. */
export const titleCase = (value: string): string => {
  return value.replaceAll("-", " ").replace(/\b\w/g, (letter) => {
    return letter.toUpperCase();
  });
};

export interface Breadcrumb {
  label: string;
  to?: string;
}

/**
 * Breadcrumb trail for a page path. Only the root crumb navigates (to
 * `rootPath`, and only when there are deeper segments); the category segments
 * have no page. The leaf shows the page title when there is one.
 */
export const buildBreadcrumbs = (
  segments: string[],
  pageTitle: string | undefined,
  rootPath: string,
): Breadcrumb[] => {
  const lastIndex = segments.length - 1;
  return segments.map((segment, index) => {
    if (index === 0) {
      return {
        label: "API Reference",
        to: segments.length > 1 ? rootPath : undefined,
      };
    }
    const label =
      index === lastIndex && pageTitle ? pageTitle : titleCase(segment);
    return { label, to: undefined };
  });
};

// --- Queries -------------------------------------------------------------

const findSectionIndex = (nodes: MdcNode[], title: string): number => {
  return nodes.findIndex((node) => {
    return isElement(node, "h3") && nodeText(node).trim() === title;
  });
};

const findGraphqlCode = (
  nodes: MdcNode[],
  from = 0,
): MdcElement | undefined => {
  return nodes.slice(from).find((node): node is MdcElement => {
    return isElement(node, "pre") && node[1].language === "graphql";
  });
};

/** The type or operation definition, always the page's first code block. */
export const definitionCode = (nodes: MdcNode[]): string | undefined => {
  return findGraphqlCode(nodes)?.[1]?.code;
};

/** The code block below an `### <title>` heading, if the schema defines one. */
export const sectionCode = (
  nodes: MdcNode[],
  title: string,
): string | undefined => {
  const index = findSectionIndex(nodes, title);
  // Example Variables arrive as a ```json block, so JSON blocks count too.
  const block =
    index >= 0
      ? nodes.slice(index + 1).find((node): node is MdcElement => {
          return (
            isElement(node, "pre") &&
            (node[1].language === "graphql" || node[1].language === "json")
          );
        })
      : undefined;
  const code = block?.[1]?.code?.trim();

  // Types without a schema-defined example still emit an empty `{}` block.
  return code && code !== "{}" ? code : undefined;
};

/**
 * The message of a deprecation notice, as renderable nodes: the children of
 * the `::api-deprecation` block (a lone paragraph is unwrapped so the alert
 * text stays inline), or, for the legacy `<aside>` shape, the children of the
 * message span. The badge is never part of it.
 */
const deprecationMessageNodes = (node: MdcElement): MdcNode[] | undefined => {
  if (node[0] === "api-deprecation") {
    const children = childrenOf(node);
    const [only] = children;

    return children.length === 1 && isElement(only, "p")
      ? childrenOf(only)
      : children;
  }

  if (hasClass(node, "api-deprecation-callout")) {
    const message = findByClass(node, "api-deprecation-message");

    return message ? childrenOf(message) : [];
  }

  return undefined;
};

export interface DeprecationNotice {
  /** The notice node as it sits in the page body. */
  node: MdcElement;
  /** The message as renderable nodes, links and inline code included. */
  nodes: MdcNode[];
  /** Plain text of the message, without the badge. */
  text: string;
  /** A minimal document, so the message can go through `ContentRenderer`. */
  document: { body: { type: "minimark"; value: MdcNode[] } };
}

/**
 * A type-level `@deprecated` is emitted as an `::api-deprecation` block (or a
 * legacy `<aside>`) in the description, before the definition. Detected by
 * structure, so any reason text is recognised.
 */
export const findDeprecationNotice = (
  body: { value?: MdcNode[] } | null | undefined,
): DeprecationNotice | undefined => {
  const nodes: MdcNode[] = body?.value ?? [];
  const definitionIndex = nodes.findIndex((node) => {
    return isElement(node, "pre");
  });
  const metadataNodes =
    definitionIndex >= 0 ? nodes.slice(0, definitionIndex) : [];

  for (const node of metadataNodes) {
    const message = isElement(node) ? deprecationMessageNodes(node) : undefined;
    if (isElement(node) && message) {
      return {
        node,
        nodes: message,
        text: message.map(nodeText).join("").trim(),
        document: { body: { type: "minimark", value: message } },
      };
    }
  }

  return undefined;
};

/**
 * The change badge (`new` / `updated`) of a type or operation page. Only nodes
 * before the definition are scanned, so member badges (after it) are ignored.
 * Keyed on the badge class, not its text, so the label case does not matter.
 */
export const findChangeBadge = (
  body: { value?: MdcNode[] } | null | undefined,
): ChangeBadge | undefined => {
  const nodes: MdcNode[] = body?.value ?? [];
  const definitionIndex = nodes.findIndex((node) => {
    return isElement(node, "pre");
  });
  const metadataNodes =
    definitionIndex >= 0 ? nodes.slice(0, definitionIndex) : [];
  const classes = metadataNodes.flatMap(function collect(
    node: MdcNode,
  ): string[] {
    return isElement(node)
      ? [...nodeClasses(node), ...childrenOf(node).flatMap(collect)]
      : [];
  });
  return CHANGE_BADGES.find((badge) => {
    return classes.includes(`${CHANGE_BADGE_CLASS_PREFIX}${badge}`);
  });
};

// --- Transforms ----------------------------------------------------------

/**
 * Sections lifted out of the prose column and rendered as cards in the code
 * column instead, with the badge each card carries — `kind` defaults to the
 * page's own schema kind. Single source of truth for both sides of the move.
 */
export const CODE_COLUMN_SECTIONS: {
  title: string;
  label?: string;
  kind?: string;
  operationOnly?: boolean;
  /**
   * A section with `attachTo` is not its own card: it is stacked under the
   * card whose section title matches this value.
   */
  attachTo?: string;
}[] = [
  { title: "Example" },
  {
    title: "Example Variables",
    label: "Variables",
    kind: "JSON",
    attachTo: "Example",
    operationOnly: true,
  },
  {
    title: "Example Response",
    label: "Response",
    kind: "JSON",
    operationOnly: true,
  },
];

/** Indexes of the moved headings and the code block following each of them. */
export const codeColumnNodeIndexes = (nodes: MdcNode[]): Set<number> => {
  const indexes = new Set<number>();

  for (const { title } of CODE_COLUMN_SECTIONS) {
    const index = findSectionIndex(nodes, title);
    if (index >= 0) indexes.add(index).add(index + 1);
  }

  return indexes;
};

/**
 * On a deprecated type, both the notice itself and the "Directives" section
 * restating it are promoted into the alert above the document.
 */
export const withoutDeprecationNotice = (
  nodes: MdcNode[],
  notice?: DeprecationNotice,
): MdcNode[] => {
  if (!notice) return nodes;

  let isInDirectivesSection = false;

  return nodes.filter((node) => {
    if (isElement(node, "h3")) {
      isInDirectivesSection = nodeText(node).trim() === "Directives";
    }

    if (isInDirectivesSection) return false;

    return node !== notice.node;
  });
};

/**
 * Deprecation notices are emitted as an `::api-deprecation` block (or, in older
 * output, a raw `<aside>`). Swap them for the same UAlert the type-level
 * notice uses, keeping the message's links and inline code as slot content.
 */
const promoteDeprecationCallout = (node: MdcNode): MdcNode => {
  if (!isElement(node)) return node;

  const message = deprecationMessageNodes(node);
  if (!message) return node;

  return [
    "UAlert",
    {
      color: "error",
      variant: "subtle",
      icon: "i-lucide-triangle-alert",
      class: "my-4",
    },
    ["template", { "v-slot:description": "" }, ...message],
  ];
};

export const BADGE_STYLES: Record<string, { color: string; variant: string }> =
  {
    "gqlmd-mdx-badge-deprecated": { color: "error", variant: "subtle" },
    [`${CHANGE_BADGE_CLASS_PREFIX}new`]: {
      color: "success",
      variant: "subtle",
    },
    [`${CHANGE_BADGE_CLASS_PREFIX}updated`]: {
      color: "info",
      variant: "subtle",
    },
    "gqlmd-mdx-badge-non-null": { color: "neutral", variant: "solid" },
  };

/**
 * Type metadata is marked with `<mark class="gqlmd-mdx-badge-*">`. Render it as
 * UBadge so it matches the badges used in the sidebar.
 */
const promoteBadges = (node: MdcNode): MdcNode => {
  if (!isElement(node)) return node;

  const classes = nodeClasses(node);
  if (node[0] === "mark" && classes.includes("gqlmd-mdx-badge")) {
    const style = classes
      .map((name) => {
        return BADGE_STYLES[name];
      })
      .find(Boolean) ?? {
      color: "neutral",
      variant: "subtle",
    };

    return [
      "UBadge",
      { ...style, size: "sm", class: "font-mono align-middle" },
      ...childrenOf(node),
    ];
  }

  return [node[0], node[1], ...childrenOf(node).map(promoteBadges)];
};

/**
 * Splits a trailing `{#id}` marker off a string in linear time (equivalent to
 * matching `/\s*\{#([^}]+)\}\s*$/`, without its backtracking).
 */
export const extractAnchor = (
  value: string,
): { id: string; text: string } | null => {
  const trimmed = value.trimEnd();
  if (!trimmed.endsWith("}")) return null;
  const closeIdx = trimmed.length - 1;
  const open = trimmed.indexOf(
    "{#",
    trimmed.lastIndexOf("}", closeIdx - 1) + 1,
  );
  if (open === -1 || open + 2 >= closeIdx) return null;
  return {
    id: trimmed.slice(open + 2, closeIdx),
    text: trimmed.slice(0, open).trimEnd(),
  };
};

/**
 * Headings carry their anchor as a trailing `{#id}` marker; lift it into the
 * element's own id so in-page links resolve.
 */
const normalizeAnchorId = (node: MdcNode): MdcNode => {
  if (!isElement(node) || !/^h[1-6]$/.test(node[0])) return node;

  const lastChild = node.at(-1);
  const anchor =
    typeof lastChild === "string" ? extractAnchor(lastChild) : null;
  if (!anchor) return node;

  const children = node.slice(2, -1) as MdcNode[];
  if (anchor.text) children.push(anchor.text);

  return [node[0], { ...node[1], id: anchor.id }, ...children];
};

/** Every generated-markup fixup the reference layout applies to a node. */
export const toRenderableNode = (node: MdcNode): MdcNode => {
  return promoteBadges(promoteDeprecationCallout(normalizeAnchorId(node)));
};

interface DocumentSection {
  id: string;
  title: string;
  nodes: MdcNode[];
}

export interface SplitDocument {
  lead: MdcNode[];
  sections: DocumentSection[];
}

/**
 * Splits a document's fixed-up node list at its `h3` boundaries, so each
 * schema section ("Arguments", "Fields", …) can be rendered on its own. The
 * nodes before the first heading are the type/operation description and
 * always stay together as `lead`. Shared by `useApiDocument` (one reactive
 * page) and `useApiSinglePage` (many pages fetched at once), which is why
 * this lives here as a plain function rather than inside either composable.
 */
export const splitDocumentSections = (nodes: MdcNode[]): SplitDocument => {
  const lead: MdcNode[] = [];
  const sections: DocumentSection[] = [];

  for (const node of nodes) {
    if (isElement(node, "h3")) {
      sections.push({
        id: node[1].id ?? `section-${sections.length}`,
        title: nodeText(node).trim(),
        nodes: [],
      });
      continue;
    }

    (sections.at(-1)?.nodes ?? lead).push(node);
  }

  return { lead, sections };
};
