import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { defineNuxtConfig } from "nuxt/config";

const layerDir = fileURLToPath(new URL(".", import.meta.url));

export default defineNuxtConfig({
  modules: [
    join(layerDir, "modules/generate"),
    join(layerDir, "modules/mdc-components"),
    "@nuxt/content",
    "@nuxt/ui",
    join(layerDir, "modules/prerender"),
  ],
  css: [join(layerDir, "app/assets/css/main.css")],
  content: {
    renderer: {
      // The formatter writes member headings (`####`) as links, so Nuxt UI's
      // heading anchor around them would nest one `<a>` inside another.
      anchorLinks: { h4: false },
    },
  },
});
