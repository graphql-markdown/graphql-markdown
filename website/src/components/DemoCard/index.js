import Link from "@docusaurus/Link";
import IconExternalLink from "@theme/Icon/ExternalLink";
import demos from "@site/src/data/demos.json";
import { DemoDescription, FrameworkIcon, mainFramework } from "./parts";
import styles from "./styles.module.css";

// The README gallery screenshots (.github/assets/demos), bundled by webpack so
// there is a single copy of each image.
const screenshotUrl = (id) =>
  require(`../../../../.github/assets/demos/${id}.jpg`).default;

const isExternal = (href) => /^https?:\/\//.test(href);

// A link in the details list: neutral text, with an icon when it leaves the site.
const MetaLink = ({ href, children }) => (
  <Link href={href} className={styles.metaLink}>
    {children}
    {isExternal(href) && <IconExternalLink width={11} height={11} />}
  </Link>
);

// Package names break after each "/" rather than inside a segment.
const breakAfterSlashes = (text) =>
  text
    .split("/")
    .flatMap((part, index, parts) =>
      index < parts.length - 1 ? [part, "/", <wbr key={index} />] : [part],
    );

// Package names read as code; anything else (e.g. "Custom formatter") as text.
const PackageName = ({ name }) =>
  name.startsWith("@") ? <code>{breakAfterSlashes(name)}</code> : name;

/**
 * One demo on the "Try it" page, read from `src/data/demos.json` (shared with
 * the homepage grid, so both show the same description). The Markdown child is
 * the section heading, kept in the page so it lands in the table of contents;
 * the main framework's logo sits beside it.
 *
 * Under it: the description, a details list (frameworks' official sites, the
 * GraphQL-Markdown preset, the config file) and the demo's links, with the
 * screenshot to the right, top-aligned with the heading. The screenshot also
 * opens the live demo; as a duplicate of the "Live demo" button it is left out
 * of the tab order and the accessibility tree.
 */
const DemoCard = ({ id, children }) => {
  const demo = demos.find((entry) => entry.id === id);
  if (!demo) {
    throw new Error(`DemoCard: no demo "${id}" in src/data/demos.json`);
  }
  const {
    name,
    description,
    framework,
    preset,
    config,
    live,
    source,
    sandbox,
  } = demo;

  return (
    <div className={styles.demo}>
      <div className={styles.body}>
        <div className={styles.title}>
          <FrameworkIcon framework={mainFramework(demo)} size="2rem" />
          {children}
        </div>
        <p>
          <DemoDescription text={description} />
        </p>
        <dl className={styles.meta}>
          <dt>Framework</dt>
          <dd>
            {framework.map((entry) => (
              <MetaLink key={entry.name} href={entry.url}>
                <FrameworkIcon framework={entry} size="0.95rem" />
                {entry.name}
              </MetaLink>
            ))}
          </dd>
          <dt>Preset</dt>
          <dd>
            <span>
              <MetaLink href={preset.link}>
                <PackageName name={preset.name} />
              </MetaLink>
              {preset.base && (
                <>
                  {" "}
                  extending <code>{breakAfterSlashes(preset.base)}</code>
                </>
              )}
            </span>
          </dd>
          <dt>Config</dt>
          <dd>
            <code>{config}</code>
          </dd>
        </dl>
        <div className={styles.actions}>
          <Link
            href={live}
            className={`button button--sm ${styles.primary}`}
            aria-label={`${name} live demo`}
          >
            Live demo
          </Link>
          <Link
            href={source}
            className={`button button--sm ${styles.secondary}`}
            aria-label={`${name} demo source on GitHub`}
          >
            Source
          </Link>
          {sandbox && (
            <Link
              href={sandbox}
              className={`button button--sm ${styles.secondary}`}
              aria-label={`Open the ${name} demo in CodeSandbox`}
            >
              CodeSandbox
            </Link>
          )}
        </div>
      </div>
      <Link
        href={live}
        className={styles.shot}
        tabIndex={-1}
        aria-hidden="true"
      >
        <img
          src={screenshotUrl(id)}
          alt={`${name} live demo`}
          width={1280}
          height={800}
          loading="lazy"
          decoding="async"
        />
      </Link>
    </div>
  );
};

export default DemoCard;
