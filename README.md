# Anis Ochilov — portfolio site

**Live:** https://aigengrau.github.io/Portfolio/ · English, [Русский](https://aigengrau.github.io/Portfolio/ru/), [日本語](https://aigengrau.github.io/Portfolio/ja/), [中文](https://aigengrau.github.io/Portfolio/zh/)

A static site that explains the production system I lead the way an appliance manual explains a product: the system drawn part by part, how a supplier's price list becomes an order, specifications and charts, then my public projects.

Every figure on the page is measured from code and dated. The employer's own repositories are private, so the site shows only their technology and measured sizes; the seven projects linked from it are public.

## How it is built

No framework and no dependencies, only Node.

```sh
node build.mjs     # writes index.html, ru/, ja/, zh/
```

- `data.json`: every number and link, measured rather than estimated.
- `content/<lang>.json`: all text, one file per language, each with exactly the shape of `en.json` (the build stops if a key is missing).
- `build.mjs`: renders the four pages, including the exploded system drawing (SVG) and the charts (HTML and CSS, each with a table view).
- `assets/`: styles, a small script for selecting parts and chart tooltips, self-hosted fonts (Sofia Sans and JetBrains Mono, SIL Open Font License).

The pages work without JavaScript, respect reduced motion, and use no cookies or tracking.
