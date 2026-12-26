// @ts-nocheck
// Note: type annotations allow type checking and IDEs autocompletion

const { themes } = require("prism-react-renderer");
const createLLMSPluginConfig = require("./llms.config");
const lightCodeTheme = themes.github,
  darkCodeTheme = themes.dracula;
const sitemapLastmod =
  process.env.DOCUSAURUS_DISABLE_GIT_METADATA === "true" ? undefined : "date";

/** @type {import('@docusaurus/types').Config} */
const config = {
  title: "GraphQL-Markdown — GraphQL schema documentation generator",
  tagline:
    "Standalone GraphQL API reference sites, or Markdown and MDX docs for your documentation framework.",
  url: "https://graphql-markdown.dev",
  baseUrl: "/",
  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",
  favicon: "img/favicon.ico",
  trailingSlash: false,
  // GitHub pages deployment config.
  organizationName: "graphql-markdown",
  projectName: "graphql-markdown.dev",

  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },
  themes: ["@docusaurus/theme-mermaid"],

  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },

  plugins: [
    [
      require.resolve("@cmfcmf/docusaurus-search-local"),
      {
        indexBlog: false,
        indexPages: false,
      },
    ],
    [
      "@docusaurus/plugin-content-docs",
      {
        id: "example-default",
        path: "./examples/default",
        routeBasePath: "examples/default",
        sidebarCollapsed: true,
        versions: { current: { noIndex: true } },
      },
    ],
    [
      "@docusaurus/plugin-content-docs",
      {
        id: "example-group-by",
        path: "./examples/group-by",
        routeBasePath: "examples/group-by",
        sidebarCollapsed: true,
        versions: { current: { noIndex: true } },
      },
    ],
    [
      "@docusaurus/plugin-content-docs",
      {
        id: "api",
        path: "./api",
        routeBasePath: "api",
        versions: { current: { noIndex: true } },
        async sidebarItemsGenerator({ defaultSidebarItemsGenerator, ...args }) {
          const items = await defaultSidebarItemsGenerator(args);
          return [
            {
              type: "link",
              label: "← Back to Docs",
              href: "/docs/intro",
              className: "sidebar-back-link",
            },
            ...items,
          ];
        },
      },
    ],
    ["docusaurus-plugin-llms", createLLMSPluginConfig()],
    [
      "@docusaurus/plugin-client-redirects",
      {
        redirects: [
          { from: "/schema", to: "/docs/guides/docusaurus" },
          {
            from: "/docs/how-it-works",
            to: "/docs/explanation/how-it-works",
          },
          {
            from: "/docs/category/advanced-settings",
            to: "/docs/category/guides",
          },
          {
            from: "/docs/advanced/integration-with-frameworks",
            to: "/docs/guides/other-frameworks",
          },
          {
            from: "/docs/advanced/docusaurus-recipes",
            to: "/docs/guides/docusaurus",
          },
          { from: "/docs/advanced/nuxt-theme", to: "/docs/guides/nuxt" },
          { from: "/docs/advanced/hook-recipes", to: "/docs/customize/hooks" },
          {
            from: "/docs/advanced/schema-loading",
            to: "/docs/guides/schema-loading",
          },
          {
            from: "/docs/advanced/additional-schema",
            to: "/docs/guides/additional-schema",
          },
          {
            from: "/docs/advanced/group-by-directive",
            to: "/docs/guides/group-by-directive",
          },
          {
            from: "/docs/advanced/namespaced-operations",
            to: "/docs/guides/namespaced-operations",
          },
          {
            from: "/docs/advanced/custom-root-types",
            to: "/docs/guides/custom-root-types",
          },
          { from: "/docs/advanced/examples", to: "/docs/guides/examples" },
          {
            from: [
              "/docs/advanced/custom-directive",
              "/docs/customize/custom-directive",
            ],
            to: "/docs/customize/decorators",
          },
          {
            from: "/docs/advanced/decorators",
            to: "/docs/customize/decorators",
          },
          {
            from: "/docs/advanced/output-adapter",
            to: "/docs/customize/output-adapter",
          },
          {
            from: "/docs/customize/custom-formatter",
            to: "/docs/reference/formatter",
          },
          { from: "/docs/advanced/jsr", to: "/docs/reference/jsr" },
          { from: "/docs/configuration", to: "/docs/reference/configuration" },
          {
            from: "/docs/configuration-cheatsheet",
            to: "/docs/reference/settings",
          },
          { from: "/docs/settings", to: "/docs/reference/settings" },
          { from: "/docs/telemetry", to: "/docs/reference/telemetry" },
          { from: "/api/diff", to: "/api/category/graphql-markdowndiff/" },
        ],
      },
    ],
    // Disabling due to known bug which causes slowdowns in the build process
    // https://github.com/facebook/docusaurus/discussions/11199
    function disableExpensiveBundlerOptimizationPlugin() {
      return {
        name: "disable-expensive-bundler-optimizations",
        configureWebpack(_config, isServer) {
          return {
            optimization: {
              concatenateModules: false,
            },
          };
        },
      };
    },
  ],

  presets: [
    [
      "classic",
      /** @type {import('@docusaurus/preset-classic').Options} */
      ({
        docs: {
          path: "docs",
          editUrl:
            "https://github.com/graphql-markdown/graphql-markdown/tree/main/",
          exclude: ["**/__*.md"],
          async sidebarItemsGenerator({
            defaultSidebarItemsGenerator,
            ...args
          }) {
            const items = await defaultSidebarItemsGenerator(args);
            return items.flatMap((item) =>
              item.type === "category" && item.label === "Reference"
                ? [
                    item,
                    { type: "link", label: "TypeScript API", href: "/api/" },
                  ]
                : [item],
            );
          },
        },
        theme: {
          customCss: ["./src/css/custom.css"],
        },
        blog: false,
        sitemap: {
          lastmod: sitemapLastmod,
          changefreq: "weekly",
          priority: 0.5,
          ignorePatterns: [
            "/examples/**",
            "/search/**",
            "/api/category/**",
            "/api/printer-legacy/**",
            "/blog/**",
          ],
          filename: "sitemap.xml",
          createSitemapItems: async (params) => {
            const { defaultCreateSitemapItems, ...rest } = params;
            const items = await defaultCreateSitemapItems(rest);
            return items.map((item) => {
              if (item.url === "https://graphql-markdown.dev/") {
                return { ...item, priority: 1.0, changefreq: "monthly" };
              }
              if (
                /\/docs\/(get-started|intro|reference\/configuration|try-it)$/.test(
                  item.url,
                )
              ) {
                return { ...item, priority: 0.9, changefreq: "monthly" };
              }
              if (item.url.includes("/docs/")) {
                return { ...item, priority: 0.7 };
              }
              if (item.url.includes("/api/")) {
                return { ...item, priority: 0.4, changefreq: "monthly" };
              }
              return item;
            });
          },
        },
      }),
    ],
  ],

  // No third-party/CDN scripts or stylesheets are loaded today (everything is
  // bundled and served from 'self'). If one is ever added here, pair its tag
  // with an `integrity` hash and `crossorigin: "anonymous"` (SRI).
  headTags: [
    // GitHub Pages doesn't support custom HTTP response headers, so a real
    // Content-Security-Policy header isn't possible here — this meta tag is
    // the closest equivalent. 'unsafe-inline' on script-src is required for
    // Docusaurus's inline hydration scripts and the JSON-LD blocks below;
    // frame-ancestors is omitted because browsers ignore it in a meta tag and
    // log a console warning.
    // img-src allows contrib.rocks for the homepage's contributors image
    // (src/pages/index.js), and connect-src allows the npm downloads API used
    // by src/hooks/useNpmDownloads.js.
    // Production only: the dev server's eval-based source maps need
    // 'unsafe-eval', so the policy would leave `docusaurus start` blank.
    ...(process.env.NODE_ENV === "production"
      ? [
          {
            tagName: "meta",
            attributes: {
              "http-equiv": "Content-Security-Policy",
              content:
                "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://contrib.rocks; connect-src 'self' https://api.npmjs.org; object-src 'none'; base-uri 'self';",
            },
          },
        ]
      : []),
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "GraphQL-Markdown",
        applicationCategory: "DeveloperApplication",
        applicationSubCategory: "DocumentationTool",
        operatingSystem: "Linux, macOS, Windows",
        description:
          "Generate a standalone GraphQL API reference site (multi-page or single-page) or Markdown and MDX docs for Docusaurus, Hugo, MkDocs, DocFX, mdBook, and other documentation frameworks.",
        url: "https://graphql-markdown.dev",
        downloadUrl: "https://www.npmjs.com/package/@graphql-markdown/cli",
        softwareVersion: "latest",
        author: {
          "@type": "Person",
          name: "Grégory Heitz",
        },
        license: "https://opensource.org/licenses/MIT",
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
        codeRepository: "https://github.com/graphql-markdown/graphql-markdown",
        programmingLanguage: ["TypeScript", "JavaScript"],
      }),
    },
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: "What is GraphQL-Markdown?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "GraphQL-Markdown is an open-source command-line tool and JavaScript/TypeScript library that auto-generates human-friendly Markdown and MDX documentation from any GraphQL schema. It includes a site scaffolder for Nuxt and Docusaurus, an official Docusaurus integration, a Nuxt theme, and formatter presets for supported documentation ecosystems such as Hugo, MkDocs, DocFX, and mdBook.",
            },
          },
          {
            "@type": "Question",
            name: "Does GraphQL-Markdown work with Apollo, Hasura, or custom GraphQL servers?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Yes. GraphQL-Markdown reads schemas from SDL files, introspection endpoints, or GraphQL config, so it works with Apollo Server, Hasura, GraphQL Yoga, and any server that exposes a standard GraphQL schema.",
            },
          },
          {
            "@type": "Question",
            name: "Can GraphQL-Markdown generate docs for custom directives?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Yes. You can document custom directives, group types by directive, and use directive metadata to drive deprecation notices, tags, access-control badges, and other custom sections in the generated output.",
            },
          },
          {
            "@type": "Question",
            name: "How is GraphQL-Markdown different from SpectaQL or GraphDoc?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "SpectaQL and GraphDoc produce standalone HTML sites. GraphQL-Markdown produces Markdown and MDX files that you commit alongside your existing docs site, so you keep your theme, search, versioning, and navigation. It is a good fit for Docusaurus and Nuxt, and for supported formatter-based ecosystems such as Hugo, MkDocs, DocFX, and mdBook.",
            },
          },
          {
            "@type": "Question",
            name: "Is GraphQL-Markdown free to use?",
            acceptedAnswer: {
              "@type": "Answer",
              text: "Yes. GraphQL-Markdown is free and open-source under the MIT license. If you use it in production, consider planting a tree via the Treeware initiative to support the project.",
            },
          },
        ],
      }),
    },
    {
      tagName: "link",
      attributes: {
        rel: "manifest",
        href: "/manifest.json",
      },
    },
    {
      tagName: "meta",
      attributes: {
        name: "theme-color",
        content: "#485e58",
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "apple-touch-icon",
        href: "/img/graphql-markdown.png",
      },
    },
  ],

  themeConfig:
    /** @type {import('@docusaurus/preset-classic').ThemeConfig} */
    ({
      image: "img/social-card.jpg",
      metadata: [
        {
          name: "description",
          content:
            "Generate a standalone GraphQL API reference site (multi-page or single-page) or Markdown and MDX docs for Docusaurus, Hugo, MkDocs, DocFX, mdBook, and more. Open source, MIT licensed.",
        },
        { name: "author", content: "Grégory Heitz" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: "GraphQL-Markdown" },
        {
          name: "twitter:description",
          content:
            "Standalone GraphQL API reference sites, single-page or multi-page, or Markdown and MDX docs for your framework. Open source, MIT licensed.",
        },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "GraphQL-Markdown" },
        { property: "og:locale", content: "en_US" },
      ],
      announcementBar: {
        id: "github-star",
        content:
          'If you like GraphQL-Markdown, give it a ⭐️ on <a target="_blank" rel="noopener noreferrer" href="https://github.com/graphql-markdown/graphql-markdown">GitHub</a>!',
        backgroundColor: "#485e58",
        textColor: "#dbf5e6",
        isCloseable: true,
      },
      navbar: {
        title: "GraphQL-Markdown",
        logo: {
          alt: "GraphQL-Markdown",
          src: "img/graphql-markdown.svg",
        },
        items: [
          {
            to: "/docs/intro",
            activeBaseRegex: "^/(docs|api)(/|$)",
            position: "right",
            label: "Docs",
          },
          {
            to: "showcase",
            position: "right",
            label: "Showcase",
          },
          {
            type: "dropdown",
            position: "right",
            label: "Examples",
            items: [
              {
                to: "/examples/default",
                label: "Default",
              },
              {
                to: "/examples/group-by",
                label: "Group by directive",
              },
            ],
          },
          {
            type: "dropdown",
            position: "right",
            label: "Demos",
            items: [
              {
                href: "https://graphql-markdown.dev/demo-astro-starlight/",
                label: "Astro / Starlight",
              },
              {
                href: "https://demo-astro-r2.edno.workers.dev/",
                label: "Astro / Starlight on Cloudflare R2",
              },
              {
                href: "https://graphql-markdown.dev/demo-docfx/",
                label: "DocFX",
              },
              {
                href: "https://graphql-markdown.dev/demo-docsify/",
                label: "Docsify",
              },
              {
                href: "https://graphql-markdown.dev/demo-docusaurus/",
                label: "Docusaurus",
              },
              {
                href: "https://graphql-markdown.dev/demo-honkit/",
                label: "HonKit",
              },
              {
                href: "https://graphql-markdown.dev/demo-hugo/",
                label: "Hugo",
              },
              {
                href: "https://graphql-markdown.dev/demo-mdbook/",
                label: "mdBook",
              },
              {
                href: "https://graphql-markdown.dev/demo-mkdocs/",
                label: "MkDocs",
              },
              {
                href: "https://graphql-markdown.dev/demo-nextjs-fumadocs/",
                label: "Next.js / Fumadocs",
              },
              {
                href: "https://graphql-markdown.dev/demo-nuxt/",
                label: "Nuxt",
              },
              {
                href: "https://graphql-markdown.dev/demo-docus/",
                label: "Nuxt / Docus",
              },
              {
                href: "https://graphql-markdown.dev/demo-pelican/",
                label: "Pelican",
              },
              {
                href: "https://graphql-markdown.dev/demo-vite-vocs/",
                label: "Vite / Vocs",
              },
              {
                href: "https://graphql-markdown.dev/demo-yard/",
                label: "YARD",
              },
              {
                href: "https://graphql-markdown.dev/demo-zola/",
                label: "Zola",
              },
              {
                type: "doc",
                docId: "try-it",
                label: "Try it yourself →",
              },
            ],
          },
          {
            to: "https://github.com/graphql-markdown/graphql-markdown/releases",
            position: "right",
            label: "Release notes",
          },
          {
            to: "https://github.com/graphql-markdown/graphql-markdown",
            position: "right",
            className: "header-github-link",
            "aria-label": "GitHub repository",
          },
        ],
      },
      footer: {
        style: "light",
        links: [
          {
            title: "Docs",
            items: [
              { label: "Get started", to: "/docs/get-started" },
              { label: "How-to guides", to: "/docs/category/guides" },
              { label: "Reference", to: "/docs/category/reference" },
              { label: "TypeScript API", to: "/api/" },
            ],
          },
          {
            title: "Community",
            items: [
              {
                label: "GitHub",
                href: "https://github.com/graphql-markdown/graphql-markdown",
              },
              { label: "Showcase", to: "/showcase" },
              {
                label: "Release notes",
                href: "https://github.com/graphql-markdown/graphql-markdown/releases",
              },
            ],
          },
          {
            title: "More",
            items: [
              {
                label: "npm",
                href: "https://www.npmjs.com/package/@graphql-markdown/cli",
              },
              { label: "Demos", to: "/#demos" },
              {
                label: "Plant a tree",
                href: "https://plant.treeware.earth/graphql-markdown/graphql-markdown",
              },
            ],
          },
        ],
        copyright: `Copyright © 2020-${new Date().getFullYear()} Grégory Heitz. Built with Docusaurus.`,
      },
      prism: {
        theme: lightCodeTheme,
        darkTheme: darkCodeTheme,
        additionalLanguages: ["diff"],
      },
    }),

  future: { v4: true },
};

module.exports = config;
