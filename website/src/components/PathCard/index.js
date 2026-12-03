import React from "react";
import Link from "@docusaurus/Link";

import styles from "./styles.module.css";

/**
 * Wraps the PathCard components on the introduction page: two cards side by
 * side, stacked when the column is narrow.
 */
export function PathCards({ children }) {
  return (
    <div className={styles.cards}>
      <div className={styles.grid}>{children}</div>
    </div>
  );
}

/**
 * One of the two ways to use GraphQL-Markdown on the introduction page. The
 * Markdown child is its description (links allowed) and the button starts that
 * path. The title is not a heading, so it stays out of the table of contents.
 */
export function PathCard({ title, to, cta, children }) {
  return (
    <div className={styles.card}>
      <p className={styles.title}>{title}</p>
      <div className={styles.text}>{children}</div>
      <div className={styles.action}>
        <Link to={to} className={`button button--sm ${styles.primary}`}>
          {cta}
        </Link>
      </div>
    </div>
  );
}
