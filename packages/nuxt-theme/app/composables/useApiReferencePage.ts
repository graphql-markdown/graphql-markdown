import type { ComputedRef, Ref } from "vue";
import { anchorIdFor } from "~/composables/useApiSinglePage";
import { referencePageTitle } from "~/utils/page-title";
import {
  LANDING_DOC_NAME,
  isChangelogDoc,
  isLandingDocPath,
} from "../../constants";

type Page = Record<string, any> | null | undefined;
type Resolved<T extends (...args: any[]) => any> = Awaited<ReturnType<T>>;

// The category (e.g. `objects`) is the second-to-last URL segment, just before the type name.
const CATEGORY_SEGMENT_INDEX = -2;

export interface ApiReferencePage {
  route: ReturnType<typeof useRoute>;
  baseURLPath: Ref<string>;
  page: Ref<Page>;
  isLandingPage: ComputedRef<boolean>;
  isChangelogPage: ComputedRef<boolean>;
  isNamespaceChooser: ComputedRef<boolean>;
  isFlat: Ref<boolean>;
  landingDocument: ComputedRef<Record<string, any> | undefined>;
  landingTitle: ComputedRef<string | undefined>;
  buckets: Resolved<typeof useApiSinglePage>["buckets"];
  sections: Resolved<typeof useApiNavigation>["sections"];
  overviewGroups: ComputedRef<
    ReturnType<Resolved<typeof useApiNavigation>["overviewGroupsFor"]>
  >;
  breadcrumbs: ComputedRef<ReturnType<typeof buildBreadcrumbs>>;
  deprecationReason: ReturnType<typeof useApiDocument>["deprecationReason"];
  document: ReturnType<typeof useApiDocument>["document"];
  definitionCard: Resolved<typeof useApiCodeCards>["definitionCard"];
  exampleCards: Resolved<typeof useApiCodeCards>["exampleCards"];
}

/**
 * Everything the catch-all API reference page binds to: the queried content
 * page, its derived schema kind, navigation, code-column cards, the flat-mode
 * redirect and SEO metadata. Kept out of `[...slug].vue` so the page stays a
 * thin template.
 */
export const useApiReferencePage = async (): Promise<ApiReferencePage> => {
  // Unlike `<script setup>`, a plain composable gets no compiler-inserted
  // context restoration after an `await`, so Nuxt-context composables called
  // past the first one must be wrapped (otherwise: NUXT_E1001).
  const nuxtApp = useNuxtApp();
  const route = useRoute();
  const config = useAppConfig();
  const baseURLPath = useApiBaseURL();

  const pathSegments = computed(() => {
    return route.path.split("/").filter(Boolean);
  });

  /** `/api-reference/types/objects/user` → `OBJECT`, for the code-column badge. */
  const schemaKind = computed(() => {
    return schemaKindLabel(pathSegments.value.at(CATEGORY_SEGMENT_INDEX));
  });

  const isOperation = computed(() => {
    return isOperationCategory(pathSegments.value.at(CATEGORY_SEGMENT_INDEX));
  });

  const { data } = await useAsyncData(route.path, async () => {
    const exact = await queryCollection("content").path(route.path).first();
    if (exact) return exact;
    return queryCollection("content")
      .path(`${route.path.replace(/\/$/, "")}/${LANDING_DOC_NAME}`)
      .first();
  });

  const page = data as Ref<Page>;

  const isLandingPage = computed(() => {
    return isLandingDocPath(page.value?.path ?? "");
  });

  // The schema changelog is a standalone page: it stays on its own route (no
  // redirect to a single-page anchor) and has no code column.
  const isChangelogPage = computed(() => {
    return isChangelogDoc({
      path: page.value?.path ?? "",
      meta: page.value?.meta,
    });
  });

  // The schema homepage: its body goes through the same generated-markup
  // fixups as every other document before `ContentRenderer` sees it.
  const landingDocument = computed<Record<string, any> | undefined>(() => {
    if (!isLandingPage.value || !page.value) {
      return undefined;
    }
    const nodes: MdcNode[] = page.value.body?.value ?? [];

    return {
      ...page.value,
      body: { ...page.value.body, value: nodes.map(toRenderableNode) },
    };
  });

  const landingTitle = computed<string | undefined>(() => {
    // Empty titles are treated as absent, hence `||`.
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
    return page.value?.title || undefined;
  });

  const { sections, overviewGroupsFor } = await nuxtApp.runWithContext(
    async () => {
      return useApiNavigation();
    },
  );
  const { isFlat } = await nuxtApp.runWithContext(async () => {
    return useHierarchyMode();
  });
  const { buckets } = await nuxtApp.runWithContext(async () => {
    return useApiSinglePage(isFlat.value);
  });
  const overviewGroups = computed(() => {
    return isLandingPage.value ? overviewGroupsFor(route.path) : [];
  });

  // Nothing generated at this path — and not the shared base route of a
  // multi-schema site, which renders the namespace chooser instead — so it's
  // a stale or mistyped link: surface a real 404 (which also fails prerender
  // crawls) rather than leaving the page stuck on its loading placeholder.
  const isNamespaceChooser = computed(() => {
    return (
      !page.value &&
      route.path.replace(/\/$/, "") === baseURLPath.value &&
      sections.value.length > 0
    );
  });
  if (!page.value && !isNamespaceChooser.value) {
    throw createError({
      statusCode: 404,
      statusMessage: `No API reference page at ${route.path}`,
      fatal: true,
    });
  }

  if (
    isFlat.value &&
    page.value &&
    !isLandingPage.value &&
    !isChangelogPage.value
  ) {
    const anchorId = anchorIdFor({
      path: page.value.path,
      kind:
        typeof page.value.meta?.kind === "string"
          ? page.value.meta.kind
          : undefined,
    });
    await nuxtApp.runWithContext(async () => {
      return navigateTo(`${baseURLPath.value}#${anchorId}`, {
        redirectCode: 301,
        replace: true,
      });
    });
  }

  const breadcrumbs = computed(() => {
    return buildBreadcrumbs(
      pathSegments.value,
      // Empty titles fall back to the path-derived label, hence `||`.
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
      page.value?.title || undefined,
      baseURLPath.value,
    );
  });

  const { documentBody, deprecationReason, document } = useApiDocument(page);

  const { definitionCard, exampleCards } = await useApiCodeCards(
    documentBody,
    schemaKind,
    isOperation,
    config.gqlmd.shikiTheme,
  );

  if (page.value) {
    const current = page.value;
    await nuxtApp.runWithContext(() => {
      useSeoMeta({
        title: referencePageTitle({
          title: current.title,
          siteTitle: config.gqlmd.siteTitle as string | undefined,
          isLanding: isLandingPage.value,
        }),
        description: current.description,
      });
    });
  }

  return {
    route,
    baseURLPath,
    page,
    isLandingPage,
    isChangelogPage,
    isNamespaceChooser,
    isFlat,
    landingDocument,
    landingTitle,
    buckets,
    sections,
    overviewGroups,
    breadcrumbs,
    deprecationReason,
    document,
    definitionCard,
    exampleCards,
  };
};
