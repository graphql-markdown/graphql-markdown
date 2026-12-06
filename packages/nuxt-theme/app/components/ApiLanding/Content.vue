<template>
  <template v-if="isFlat">
    <header v-if="hasIntro" class="api-landing-intro mb-16">
      <h1 v-if="landingTitle">{{ landingTitle }}</h1>
      <ContentRenderer
        v-if="landingDocument"
        :value="landingDocument"
        class="markdown-text-body markdown-lead"
      />
    </header>
    <ApiSinglePageSection
      v-for="bucket in buckets"
      :key="bucket.id"
      :bucket="bucket"
    />
  </template>
  <ApiNamespaceLanding
    v-else
    :title="landingTitle || DEFAULT_LANDING_TITLE"
    description="Browse the API by operation or schema type."
    :document="landingDocument"
    :items="overviewGroups"
  />
</template>

<script setup lang="ts">
import type { ApiReferencePage } from "~/composables/useApiReferencePage";

/**
 * The schema homepage body of the API reference: the single-page view when the
 * hierarchy is flat, the namespace landing otherwise. Internal to the page, so
 * it lives in a subfolder and is not part of the swizzle manifest.
 */
const props = defineProps<{
  isFlat: boolean;
  landingDocument: ApiReferencePage["landingDocument"]["value"];
  landingTitle: ApiReferencePage["landingTitle"]["value"];
  buckets: ApiReferencePage["buckets"]["value"];
  overviewGroups: ApiReferencePage["overviewGroups"]["value"];
}>();

const DEFAULT_LANDING_TITLE = "Schema Documentation";
const hasIntro = computed(() =>
  Boolean(props.landingDocument || props.landingTitle),
);
</script>
