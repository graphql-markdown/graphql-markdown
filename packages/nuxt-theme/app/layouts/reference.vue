<template>
  <div class="flex min-h-screen flex-col bg-default font-sans text-default">
    <SiteHeader>
      <template #leading>
        <UButton
          icon="i-lucide-menu"
          color="neutral"
          variant="ghost"
          class="lg:hidden"
          aria-label="Open navigation"
          @click="isSidebarOpen = true"
        />
      </template>

      <template #right>
        <UContentSearchButton />

        <UButton
          v-if="config.gqlmd.githubUrl"
          :to="config.gqlmd.githubUrl"
          target="_blank"
          icon="i-lucide-github"
          color="neutral"
          variant="outline"
          aria-label="Repository on GitHub"
          title="Repository on GitHub"
        />
      </template>
    </SiteHeader>

    <div class="relative flex w-full flex-1">
      <USidebar
        v-model:open="isSidebarOpen"
        collapsible="offcanvas"
        mode="slideover"
        title="GraphQL API"
        :ui="{
          container:
            'top-(--ui-header-height) h-[calc(100vh-var(--ui-header-height)-var(--gqlmd-footer-height))] border-r border-default bg-muted',
          header: 'px-8',
          body: 'p-8 pt-4',
        }"
        class="[--sidebar-width:var(--gqlmd-sidebar-width)]"
      >
        <!-- A custom header replaces Nuxt UI's own, close button included, and
             on phones the slide-over covers the whole page. -->
        <template #header="{ close }">
          <!-- The base route is where the schema homepage renders as the intro.
               Already on it (the single-page view, scrolled down an entry), the
               router sees no route change and wouldn't move, so scroll back up. -->
          <NuxtLink
            :to="baseURLPath"
            class="block text-sm font-semibold text-dimmed transition hover:text-primary"
            @click="onHeaderClick"
          >
            GraphQL API
          </NuxtLink>
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            class="ms-auto lg:hidden"
            aria-label="Close navigation"
            @click="close"
          />
        </template>

        <!-- `default-open` opens only branches holding a leaf whose `path`
             equals the route path. Single-page leaves are `#anchor` links that
             never match, so there it would collapse every bucket and hide the
             active entry; leaving it unset opens every bucket instead. -->
        <div @click="onSidebarClick">
          <UContentNavigation
            class="gqlmd-api-nav"
            :navigation="
              navigationSections as unknown as ContentNavigationItem[]
            "
            :default-open="isFlat ? undefined : true"
            :ui="{ link: 'text-sm', trigger: 'font-normal' }"
          />
        </div>
      </USidebar>

      <slot />
    </div>

    <SiteFooter sticky container-class="max-w-none px-4 md:px-8" />

    <ClientOnly>
      <!-- Nuxt UI reads the dialog's accessible name from `contentSearch.title`
           and `contentSearch.description`, which its bundled locales do not
           define — without these props the modal announces the raw keys. -->
      <!-- Search groups are keyed by `path`; branches have none, so give them one
           here (the sidebar keeps the raw tree). -->
      <UContentSearch
        :navigation="searchNavigation as unknown as ContentNavigationItem[]"
        :files="singlePageSearchFiles"
        title="Search the API reference"
        description="Find an operation, type, field, or example by name."
      />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import type { ContentNavigationItem } from "@nuxt/content";
import {
  useApiSinglePageNavigation,
  useChangelogPath,
} from "~/composables/useApiSinglePage";
import {
  toSinglePageSearchSections,
  withSearchGroupIds,
} from "~/utils/search-sections";
import { scrollToIntro } from "~/utils/scroll-to-intro";
import { shouldCloseSidebar } from "~/utils/sidebar-links";
import { isSinglePageRoute } from "~/utils/single-page-route";

const config = useAppConfig();
const baseURLPath = useApiBaseURL();
const isSidebarOpen = ref(true);
const route = useRoute();

/** The width from which `USidebar` is a column instead of a slide-over. */
const SIDEBAR_COLUMN_QUERY = "(min-width: 64rem)";

// The slide-over covers the page, so following one of its links closes it. The
// desktop column must stay open.
const onSidebarClick = (event: MouseEvent): void => {
  const isColumn = window.matchMedia(SIDEBAR_COLUMN_QUERY).matches;
  if (shouldCloseSidebar(event, isColumn)) {
    isSidebarOpen.value = false;
  }
};

const onHeaderClick = (event: MouseEvent): void => {
  scrollToIntro(route.path, baseURLPath.value);
  onSidebarClick(event);
};

// @nuxt/content's ContentNavigationItem requires a `path` on every node,
// including branches — real Nuxt Content trees always have one (folder index
// pages). This layer's own ApiNavigationBranch is a synthetic category
// grouping with no backing page, so it deliberately omits `path`; the two
// components below only ever read `title`/`children`/a leaf's own `path`, so
// the cast at each binding is safe in practice even though the type doesn't
// structurally match. UContentNavigation's `navigation` prop actually wants
// the stricter ContentNavigationLink (which extends this with only optional
// fields), so the same cast satisfies it too.
const { isFlat } = await useHierarchyMode();
const { buckets } = await useApiSinglePage(isFlat.value);
const { sections } = await useApiNavigation();
const changelogPath = await useChangelogPath(() => route.path);

const { activeAnchor } = useActiveEntry(isFlat);

// Bare `#anchor` links only work on the single page itself; from the changelog
// page, the sidebar and search have to lead back to it.
const isOnSinglePage = computed(() =>
  isSinglePageRoute(route.path, baseURLPath.value),
);

const navigationSections = computed(() => {
  if (!isFlat.value) {
    return sections.value;
  }
  return useApiSinglePageNavigation(
    buckets.value,
    isOnSinglePage.value ? activeAnchor.value : undefined,
    changelogPath.value,
    isOnSinglePage.value
      ? undefined
      : (anchorId) => `${baseURLPath.value}#${anchorId}`,
  );
});

// Nuxt UI matches search sections to leaves by the path before `#`, so away
// from the single page both use the entry's own page, which redirects.
const searchNavigation = computed(() =>
  withSearchGroupIds(
    isFlat.value && !isOnSinglePage.value
      ? useApiSinglePageNavigation(
          buckets.value,
          undefined,
          changelogPath.value,
          (anchorId) => `${baseURLPath.value}/${anchorId}`,
        )
      : navigationSections.value,
  ),
);

// Keep the highlighted sidebar link visible as the page scrolls.
watch(
  activeAnchor,
  (id) => {
    if (!id) {
      return;
    }
    const links = document.querySelectorAll<HTMLAnchorElement>(
      ".gqlmd-api-nav a[href]",
    );
    const link = Array.from(links).find((candidate) => {
      return candidate.getAttribute("href")?.endsWith(`#${id}`);
    });
    link?.scrollIntoView({ block: "nearest" });
  },
  { flush: "post" },
);

const { data: searchFiles } = await useAsyncData("api-reference-search", () =>
  queryCollectionSearchSections("content", { ignoredTags: ["style"] }),
);

// Flat hierarchy's sidebar leaves are `#anchor` links, so search results must
// carry the same `#anchor` ids for Nuxt UI to match them.
const singlePageSearchFiles = computed(() =>
  toSinglePageSearchSections(searchFiles.value ?? [], isFlat.value, {
    isOnSinglePage: isOnSinglePage.value,
    changelogPath: changelogPath.value,
  }),
);
</script>

<style scoped>
/* Top-level section headers */
/* fallow-ignore-next-line css-selector-complexity -- Nuxt UI navigation slots have no class hooks */
.gqlmd-api-nav > ul > li[data-slot="itemWithChildren"] > button {
  font-size: 0.85rem;
  font-weight: 800;
  text-transform: uppercase;
  color: var(--ui-primary);
}

/* Nested section headers (inside content divs at any depth) */
/* fallow-ignore-next-line css-selector-complexity -- Nuxt UI navigation slots have no class hooks */
.gqlmd-api-nav [data-slot="content"] li[data-slot="itemWithChildren"] > button {
  font-weight: 400;
  font-size: 0.875rem;
  text-transform: none;
}
</style>
