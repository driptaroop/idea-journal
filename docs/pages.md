# Idea Journal on GitHub Pages

The [product page](../frontend/pages/index.html) is a static site at [driptaroop.github.io/idea-journal/](https://driptaroop.github.io/idea-journal/). Its sample notes live in the browser. The page makes no requests to a journal installation. It has a separate build from the application and its release packages.

## Local review

Use Node.js 26 and run these commands from the repository root.

```sh
npm ci
npx playwright install chromium
npm run pages:check
npm run pages:preview
```

Open the URL Vite prints, including `/idea-journal/`. Use `npm run pages:dev` for live editing. To build without running Chromium, use `npm run pages:build`. The output is `build/pages/`. That directory is replaced on each build.

The check serves the compiled site under the repository path. It tests desktop and touch interactions, reduced motion, keyboard focus, the Docker command, screenshot expansion, clipboard fallback, accessibility and navigation with JavaScript disabled. It also checks the agent setup links and keyboard access to the sample REST endpoints.

The same check verifies the search title, description, main heading, canonical and Open Graph URLs, share image and mobile illustration. The search title names the product category. The visible headline and social card keep “Decide what to build.”

For changes to the first screen, run three mobile Lighthouse audits with a cold cache against the production preview. Save reports outside `build/pages/`. Compare median Largest Contentful Paint (LCP), layout shift and blocking time. Check the first trail note on a phone as well.

## Publishing

1. Before the first deployment, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** in [the public repository](https://github.com/driptaroop/idea-journal/settings/pages). The repository root contains development files. Publish only the Pages artifact.
2. Follow the [existing review and approval process](publishing.md). The [Product page workflow](../.github/workflows/pages.yml) checks pull requests that touch the site, companion package, shared images, npm files or workflow. Pull requests cannot deploy.
3. After merge, a matching push to the public `main` branch builds and tests the site. The deploy job publishes the tested `build/pages/` artifact to the `github-pages` environment. **Actions → Product page → Run workflow** on `main` can republish the current revision. A manual run on a different branch only tests it.
4. Open the deployment URL and check the trail, tour, agent example, install commands, repository links and [share image](https://driptaroop.github.io/idea-journal/share.png). A failed build leaves the previous successful deployment in place. To restore an earlier design, revert the corresponding change through review.

The [release workflow](../.github/workflows/release.yml) also runs on every push to `main`, including page updates. Manually running **Product page** does not run the release workflow.

## Search visibility after publication

1. Check the live page and social image. Expect HTTP 200 on both, the correct HTML and PNG content types and no indexing restrictions in the headers. Confirm the page declares the exact project URL as its canonical, including the trailing slash. Check the mobile rendering of the API example and installation links.

   ```sh
   url=https://driptaroop.github.io/idea-journal/
   curl -fsS -D - -o /dev/null "$url"
   curl -fsS -D - -o /dev/null "${url}share.png"
   ```

2. Once the page is available, set the repository website to that URL and verify the [product page](https://driptaroop.github.io/idea-journal/) link in the README.
3. Verify the project URL prefix in Search Console. Use [URL Inspection](https://support.google.com/webmasters/answer/9012289) to test the live URL and request indexing. Check Google's selected canonical once indexed. The tour, agents and install links are sections of the same page.
4. Compare the first two 28-day periods after indexing in the [Performance report](https://support.google.com/webmasters/answer/7576553). Split branded and nonbranded queries by device. Record clicks, impressions, click-through rate and position. If traffic is sparse, wait for more data before changing copy. When enough field data exists, review [Core Web Vitals](https://developers.google.com/search/docs/appearance/core-web-vitals) separately from the local Lighthouse results.

## Maintenance

- Keep the example in “API & agents” aligned with the [API contract](../api-spec/openapi.yaml) and [research guide](../skills/idea-journal-research/references/research.md). The example is illustrative and never needs a token.
- Keep the Vite base, canonical and social URLs, and browser check in sync if the site moves. GitHub documents [custom Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
- Source screenshots come from [the README tour](images/). The Bookwing files in [the shared public directory](../frontend/prototype/public/) are also used by the app. Vite includes only referenced assets and [the page's public files](../frontend/pages/public/).
- The journal illustration is an original generated image encoded as WebP. Keep the 1448 × 1086 original and the 880 × 660 mobile version in the same proportions so the trail markers stay aligned. Regenerate the smaller file from the original at WebP quality 82 when the artwork changes. The [1200 × 630 share image](../frontend/pages/public/share.png) is a static rendering of the approved design. Refresh it when the headline or artwork changes.
- Fonts are local Latin subsets of Bitter and Source Sans 3. The SVG sprite contains Lucide icons. [Licenses](../frontend/pages/public/licenses/) ship with the build. The GitHub mark comes from [Simple Icons](https://simpleicons.org/).

## Public page measurement

The homepage head includes the public Google verification tag. Keep it when updating the page. After deployment verify the URL-prefix property in Search Console, then import that property in Bing Webmaster Tools.

[Measurement code](../frontend/pages/measurement.js) uses the [Umami Cloud HTTP endpoint](https://docs.umami.is/docs/api/sending-stats) with the public website ID. Do not also install the hosted script, which would count visits twice. Reporting runs automatically only on the top-level production homepage, without an opt-in prompt. Review this behavior and applicable notice and consent requirements before publication. Do Not Track and Global Privacy Control disable reporting.

Each page load can send one page view and one of each action. The events are install_opened for Get started, docker_copied after a successful clipboard write and releases_opened for Choose a download. These are signs of installation intent. They do not measure completed installations. The fixed path and recognized referrer domains exclude query strings, fragments and arbitrary text. The service receives normal network information such as IP and browser headers. The installed journal has no integration with this module.

The browser checks intercept reporting and send no live events. After deployment confirm a page view and an action in Umami with a normal browser visit. Check [Hobby limits](https://umami.is/pricing) periodically. If unavailable, installation still works and Search Console remains the source for search clicks.
