import Link from "@docusaurus/Link";
import useBaseUrl from "@docusaurus/useBaseUrl";
import styles from "./parts.module.css";

/**
 * A framework logo in the current text colour: the image (static/img/frameworks)
 * is a CSS mask over `currentColor`, so every logo matches the theme. Without an
 * image (no official logo, or one that is unreadable in one colour) the
 * framework's initial stands in; `"icon": null` (a theme) shows nothing.
 */
export const FrameworkIcon = ({ framework, size = "1em", className }) => {
  const url = useBaseUrl(
    framework.icon ? `/img/frameworks/${framework.icon}` : "/",
  );
  if (framework.icon === null) {
    return null;
  }
  const style = { "--size": size };
  if (framework.icon) {
    style["--icon"] = `url("${url}")`;
  }
  return (
    <span
      className={[
        styles.icon,
        framework.icon ? styles.logo : styles.initial,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={style}
      aria-hidden="true"
    >
      {framework.icon ? null : framework.name.charAt(0)}
    </span>
  );
};

/** The framework a demo is named after, for its title icon. */
export const mainFramework = (demo) =>
  demo.framework.find(({ name }) => name === demo.mainFramework) ??
  demo.framework[0];

/**
 * A demo description from src/data/demos.json: plain text, where
 * `[text](link)` becomes a link.
 */
export const DemoDescription = ({ text }) =>
  text.split(/(\[[^\]]+\]\([^)]+\))/).map((part, index) => {
    const match = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return match ? (
      <Link key={index} to={match[2]}>
        {match[1]}
      </Link>
    ) : (
      part
    );
  });
