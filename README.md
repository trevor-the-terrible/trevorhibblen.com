# trevorhibblen.com

Two static pages. Everything served lives in `site/`. There is no build step.

## Run locally
With Bun installed, run `bun dev` from the repository root and open the URL it prints (http://127.0.0.1:3000 by default). The browser refreshes when you save changes. No package installation is needed.

To use [PDM](https://pdm-project.org/) instead, run `pdm install` once, then `pdm dev` for http://localhost:4321.

## Résumé
Open `/resume.html` directly or follow the `>_ resume` link in the corner of the homepage. Only that page loads the résumé. The greeting still opens LinkedIn.

The desktop header loads only the visible theme’s 190 × 63 ASCII portrait. Inspect the markup with `gzip -dc site/portrait-light.gz` or `gzip -dc site/portrait-dark.gz`. Serve these as static files so the browser can decompress them. Narrow screens skip both downloads. The inline ramen bowl also works without JavaScript and when the portrait fails to load.

Select an employer to read about a role. Select a skill to see where else Trevor used it, then an employer to return to that role. Press `1` for experience, `2` for skills, `↑` or `↓` to navigate, and `/` to filter by skill or employer. `Esc` clears the filter or returns to the last role.

Edit the articles in [site/resume.html](site/resume.html) to update the résumé. The page builds the skill index from the comma-separated technologies and techniques in each role. Duration counts each calendar month in those roles once, including the start and end months. A role with no end date runs through the current month. Printing or disabling JavaScript shows all roles together.

Run `node tests/resume.cjs` with the same Playwright and Chromium setup as the [backdrop check](#check-the-ascii-backdrop).

## Size budget
Run `python3 tests/site-budget.py` to check that every file in `site/` totals less than 70,000 bytes before HTTP compression. Deployment runs this check before uploading. This counts both pages, the light animation, font, and procedural dark renderer. Dark mode needs no image or video download.

The variable Space Grotesk font contains the greeting plus Q and T. Keeping those two extra letters preserved the apostrophe’s rendering in desktop and 4K Chromium screenshots. The [font license](site/SpaceGrotesk-OFL.txt) ships alongside it.

When the greeting changes, update `--text` below, regenerate the font, and run the backdrop check to catch fallback glyphs.
```sh
curl -fsSL 'https://raw.githubusercontent.com/floriankarsten/space-grotesk/03507d024a01282884232081fc6011c09ff4e849/fonts/ttf/SpaceGrotesk%5Bwght%5D.ttf' -o /tmp/SpaceGrotesk.ttf
uv run --no-project --with 'fonttools[woff]==4.69.1' fonttools subset /tmp/SpaceGrotesk.ttf --text="howdy. i'm trevor. this is where i park my name." --unicodes=U+0051,U+0054 --layout-features=kern --flavor=woff2 --output-file=site/SpaceGrotesk-Latin.woff2
```

## Backgrounds
Light mode samples a blurred region of the original animation at 15 fps. Its source is `site/light.gif` in commit `05a2325` (same blob as `3d56bf4`). Regenerate with `ffmpeg` and `avifenc`:
```sh
git show 05a2325:site/light.gif | ffmpeg -y -i pipe:0 -vf "format=gbrp,gblur=sigma=8:steps=6,crop=104:64,scale=32:16:flags=lanczos,tpad=stop=3:stop_mode=clone,tile=14x14,format=rgb24" -frames:v 1 /tmp/light-sheet.png
avifenc -q 43 -s 0 -y 444 --cicp 1/13/1 -r full /tmp/light-sheet.png site/light.avif
```
The light-mode ASCII study renders this source animation as colored JavaScript punctuation (`. , : ; = + * % { }`) on a 9x14px monospace grid. Character density follows luminance, adjacent glyphs crossfade, and source frames interpolate at 35% playback speed. The full source frame stretches to fill the viewport; there is no image layer underneath the characters.

The centered greeting uses Space Grotesk at weight 525 for the heading and 400 for the introduction. They share a left edge and nearly the same width. At 440px and below, each introductory sentence gets its own line. Both themes soften the backdrop behind the text. The entire greeting links to Trevor’s LinkedIn profile in a new tab and has a visible keyboard focus outline. “howdy.”, “i'm trevor.”, and “this is where i park my name.” fade in sequentially, each over 900ms, starting at 0ms, 950ms, and 1900ms respectively; reduced motion shows all three immediately.

In light mode, mouse movement pulls nearby glyphs in its direction and increases their density and contrast; the wake decays after movement stops. Crossing strokes blend their displacement directions instead of replacing them abruptly, and intensity uses the strongest stroke rather than adding strokes together. Touch-only devices retain the ambient animation, and reduced motion disables the interaction.

Dark mode renders an ASCII starfield on the existing canvas. Stars enter from all four edges and recede toward the center at different speeds. The median star covers about 1% of its remaining distance each second, matching the supplied pixel-galaxy clip. Faster stars fade and reappear at the edges more often to keep the field evenly populated. Occasional upright and diagonal sparkles have bright cores and colored halos. Hovering makes nearby stars sparkle. Sweeping the mouse leaves a short, fading trail of light without steering the stars. Dark mode draws up to 1,000 stars at 30 fps without loading a video or sprite sheet.

Reduced motion renders a static frame and disables interaction. Hidden tabs stop rendering. Without JavaScript, the page retains its solid theme color. A missing light source also retains its theme color. The dark galaxy works independently of that image. The renderer runs in `site/index.html` with no runtime dependencies or external fonts.

## Check the ASCII backdrop
With Playwright available to Node and Chromium installed, run `node tests/ascii-backdrop.cjs`. Set `NODE_PATH` to an existing Playwright installation's `node_modules` if needed, and `CHROMIUM_PATH` if Chromium is not at `/usr/bin/chromium`. The check covers the punctuation-only renderer, both themes, desktop/phone sizes, animation, galaxy edge entry, sustained spread, hover sparkles, fading trails, and touch input, light-mode mouse displacement, settling, and repeated intersecting circles, reduced motion, first and repeated live theme changes without refreshing, missing images, greeting alignment, and bundled font loading. Screenshots are written to `/tmp/ascii-backdrop-*.png`.

## Deploy
Pushing to `main` runs `.github/workflows/default-release.yml`, which syncs `site/` to S3 and invalidates the CloudFront cache.

Required secrets
  - SITE_BUCKET
  - SITE_CLOUDFRONT_DISTRIBUTION_ID
  - AWS_REGION
  - AWS_ACCESS_KEY_ID
  - AWS_SECRET_ACCESS_KEY

Manual deploy with the same variables exported:
```sh
aws s3 sync site "s3://$SITE_BUCKET" --cache-control "public, max-age=0, s-maxage=31536000, must-revalidate"
aws cloudfront create-invalidation --distribution-id "$SITE_CLOUDFRONT_DISTRIBUTION_ID" --paths "/*"
```
