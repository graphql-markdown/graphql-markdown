---
sidebar_position: 20
description: Understand how GraphQL-Markdown builds the links between generated pages, and how baseURL, linkRoot and your framework decide the final URLs.
keywords:
  - GraphQL-Markdown links
  - baseURL
  - linkRoot
  - cross-links
  - relative links
  - broken links
---

# Links and URLs

Every generated page links to the types it uses. Those links have to match the URLs your framework serves. This page explains how that works. For the exact settings, see the [settings reference](/docs/reference/settings).

## Two settings, two jobs

[`baseURL`](/docs/reference/settings#baseurl) and [`linkRoot`](/docs/reference/settings#linkroot) look alike, but they act on different things.

- `baseURL` decides **where the files go** and is also part of every link. It is the folder name under [`rootPath`](/docs/reference/settings#rootpath).
- `linkRoot` decides **how the links start**. It is the prefix written in front of `baseURL` in every cross-link.

The generator can't see your site. A cross-link is `linkRoot` + `baseURL` + the type's path, so the links only line up if `linkRoot` matches the URL where your framework serves `rootPath`, the parent of the `baseURL` folder.

## Why they can drift apart

A framework turns a file path into a URL with its own rules. It may add a site prefix, drop the file extension, or serve the folder from a custom route.

The generator knows none of this. So the link to the `Post` type is built from `linkRoot` and the type's path, and nothing checks it against your site. When `linkRoot` is wrong, the pages still build, but the links lead nowhere.

The default `linkRoot` is `/`, which is right when the folder sits at the root of the site. If your sidebar entry for the schema lives under another route, set `linkRoot` to that route.

## Absolute and relative links

Frameworks differ in what they accept, so formatters print links in the style that suits each one.

- **Absolute links** start from the site root, for example `/docs/schema/objects/post`. They don't change when a page moves, but they depend on `linkRoot` being correct.
- **Relative links** are computed from the page that holds them. They don't start from the site root.

Some formatters make a choice for their framework:

- The mdBook preset prints page-relative `.md` links.
- HonKit links use the `.html` extension.
- mdBook and MkDocs rewrite their internal links to relative paths after writing the files.

That last step reads the files back. With an [output adapter](/docs/reference/output-adapter#reading-back) that can't serve them back, those links stay absolute.

For the other frameworks, see the [formatter list](/docs/guides/other-frameworks#supported-formatters) and the README of each preset.

## When links break

Most broken links come from a mismatch between `linkRoot` and the served URL. Check these first:

1. Open a generated page and read one cross-link as written.
2. Compare it with the real URL of the target page in your running site.
3. Adjust `linkRoot` until the start of both matches, then regenerate.
