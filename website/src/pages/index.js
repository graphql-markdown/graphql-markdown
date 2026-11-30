import { useState } from "react";
import clsx from "clsx";
import Link from "@docusaurus/Link";
import Layout from "@theme/Layout";
import CodeBlock from "@theme/CodeBlock";
import ThemedImage from "@theme/ThemedImage";
import useBaseUrl from "@docusaurus/useBaseUrl";
import HomepageFeatures from "@site/src/components/HomepageFeatures";

import styles from "./index.module.css";
import useNpmDownloads from "@site/src/hooks/useNpmDownloads";
import showcaseData from "@site/src/data/showcase.json";

const SHOWCASE_NAMES = [
  "Saleor",
  "IOTA",
  "Bitquery",
  "Browserless.io",
  "Aragon",
  "Sablier",
  "MONEI",
  "CivicEngine",
  "epilot",
  "Coral",
];

const MORE_COUNT =
  Math.floor((showcaseData.length - SHOWCASE_NAMES.length) / 10) * 10;

const SHOWCASE_BY_NAME = new Map(
  showcaseData.map((entry) => [entry.name.toLowerCase(), entry.href]),
);

function InstallCommand() {
  const [copied, setCopied] = useState(false);
  const cmd = "npm create graphql-markdown-docs@latest";

  function handleCopy() {
    navigator.clipboard
      .writeText(cmd)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch((error) => {
        console.error("Failed to copy install command to clipboard:", error);
      });
  }

  return (
    <>
      <div className={styles.installBlock}>
        <span className={styles.installPrompt}>$</span>
        <code className={styles.installCmd}>{cmd}</code>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={handleCopy}
          aria-label="Copy install command"
        >
          {copied ? "✓ Copied" : "Copy"}
        </button>
        <span className={styles.srOnly} aria-live="polite">
          {copied ? "Copied to clipboard" : ""}
        </span>
      </div>
    </>
  );
}

const HERO_SDL = `"""
A unit of work tracked in the workspace.
"""
type Project implements Node {
  id: ID!
  name: String!
  status: ProjectStatus!
  owner: User!
  folder: Folder
  updatedAt: DateTime!
  state: String @deprecated(reason: "Use status")
}`;

function HeroPreview() {
  return (
    <div className={styles.heroPreview}>
      <figure className={styles.previewPane}>
        <figcaption className={styles.paneTab}>schema.graphql</figcaption>
        <CodeBlock language="graphql" className={styles.previewCode}>
          {HERO_SDL}
        </CodeBlock>
      </figure>
      <figure className={clsx(styles.previewPane, styles.previewPaneOutput)}>
        <figcaption className={styles.paneTab}>
          <span>Generated page</span>
          <a
            href="https://graphql-markdown.dev/demo-nuxt/api-reference/#objects-project"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.paneLink}
          >
            Live demo ↗
          </a>
        </figcaption>
        <ThemedImage
          className={styles.previewShot}
          alt="Generated API reference page for the Project type: description, fields with type badges, and the SDL"
          sources={{
            light: useBaseUrl("/img/hero-output.webp"),
            dark: useBaseUrl("/img/hero-output-dark.webp"),
          }}
          width={1440}
          height={1080}
          fetchPriority="high"
          decoding="async"
        />
      </figure>
    </div>
  );
}

function HomepageHeader() {
  return (
    <header className={clsx("hero hero--secondary", styles.heroBanner)}>
      <div className="container">
        <h1 className={styles.heroTitle}>
          Turn any{" "}
          <a
            target="_blank"
            rel="noopener noreferrer"
            href="https://graphql.org/"
            className={styles.accentPinkLink}
          >
            GraphQL
          </a>{" "}
          schema into an API reference site or Markdown docs
        </h1>

        <p className={styles.heroSubtitle}>
          Scaffold a standalone reference site, multi-page or single-page, or
          add docs to an existing{" "}
          <span className={styles.accentGreen}>
            Docusaurus, Hugo, MkDocs, DocFX, mdBook
          </span>{" "}
          and more.
        </p>

        <InstallCommand />

        <div
          className={clsx("margin-top--lg margin-bottom--md", styles.buttons)}
        >
          <Link
            className={clsx(
              "button button--lg",
              styles.heroButton,
              styles.heroButtonPrimary,
            )}
            to="/docs/guides/nuxt"
          >
            Start with Nuxt →
          </Link>
          <Link
            className={clsx(
              "button button--outline button--lg",
              styles.heroButton,
              styles.heroButtonSecondary,
            )}
            to="/docs/get-started#create-a-new-site"
          >
            Docusaurus →
          </Link>
          <Link
            className={clsx(
              "button button--outline button--lg",
              styles.heroButton,
              styles.heroButtonSecondary,
            )}
            to="/docs/guides/other-frameworks"
          >
            Other ecosystems →
          </Link>
        </div>

        <HeroPreview />
      </div>
    </header>
  );
}

function TrustedBy() {
  const downloads = useNpmDownloads("@graphql-markdown/core");
  return (
    <div className={styles.trustedBy}>
      <span className={styles.trustedByLabel}>Trusted by teams at</span>
      <div className={styles.trustedByNames}>
        {SHOWCASE_NAMES.map((name) => {
          const href = SHOWCASE_BY_NAME.get(name.toLowerCase());
          return href ? (
            <a
              key={name}
              href={href}
              className={styles.trustedByChip}
              target="_blank"
              rel="noopener noreferrer"
            >
              {name}
            </a>
          ) : (
            <span key={name} className={styles.trustedByChip}>
              {name}
            </span>
          );
        })}
        <span className={styles.trustedByStats}>
          <Link to="/showcase" className={styles.trustedByMore}>
            +{MORE_COUNT} more
          </Link>
          <span className={styles.trustedBySep}>·</span>
          <a
            href="https://www.npmjs.com/package/@graphql-markdown/core"
            className={styles.downloadsChip}
            target="_blank"
            rel="noopener noreferrer"
          >
            {downloads} weekly downloads
          </a>
        </span>
      </div>
    </div>
  );
}

function Thanks() {
  return (
    <div className="col col--6 col--offset-3 padding-bottom--xl">
      <div className="text--center">
        <h2 className="padding-bottom--md">Thanks to our contributors</h2>
        <a href="https://github.com/graphql-markdown/graphql-markdown/graphs/contributors">
          <img
            src="https://contrib.rocks/image?repo=graphql-markdown/graphql-markdown&columns=8"
            alt="contributors"
            width={540}
            height={200}
            loading="lazy"
          />
        </a>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <Layout
      title="GraphQL-Markdown — GraphQL schema documentation generator"
      description="Generate a standalone GraphQL API reference site (multi-page or single-page) or Markdown and MDX docs for Docusaurus, Hugo, MkDocs, DocFX, mdBook, and more. Open source, MIT licensed."
    >
      <HomepageHeader />
      <TrustedBy />
      <main>
        <HomepageFeatures />
      </main>
      <Thanks />
    </Layout>
  );
}
