import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import IconExternalLink from "@theme/Icon/ExternalLink";
import styles from "./styles.module.css";

// The site's host, without "www.", shown under its name.
const hostname = (href) => new URL(href).hostname.replace(/^www\./, "");

/**
 * One site on the showcase page: its screenshot (static/img/showcase), framed
 * like the "Try it" demo screenshots, with its name and host underneath. The
 * whole card links to the site; the screenshot is decorative, as the name
 * already labels the link.
 */
const ShowcaseCard = ({ name, href, image, featured }) => {
  const src = useBaseUrl(`/img/showcase/${image}.png`);
  return (
    <Link
      href={href}
      className={featured ? `${styles.card} ${styles.featured}` : styles.card}
    >
      <span className={styles.shot}>
        <img
          src={src}
          alt=""
          width={1800}
          height={1250}
          loading="lazy"
          decoding="async"
        />
      </span>
      <span className={styles.caption}>
        <span className={styles.name}>
          {name}
          <IconExternalLink width={11} height={11} />
        </span>
        <span className={styles.host}>{hostname(href)}</span>
      </span>
    </Link>
  );
};

export default ShowcaseCard;
