# trevorhibblen.com

A single static page. Everything served lives in `site/`; there is no build step.

## Run local
Requires [PDM](https://pdm-project.org/). `pdm dev` serves `site/` on http://localhost:4321 and reloads the browser when a file in `site/` changes.
```sh
pdm install
pdm dev
```
For port 3000, run `pdm run livereload site -p 3000`. Serve the entire `site/` directory: `bun site/index.html` returns the HTML fallback for the dynamically loaded background images, leaving the background blank.

## Size budget
Run `python3 tests/site-budget.py` to check that every file in `site/` totals less than 70,000 bytes before HTTP compression. Deployment runs this check before uploading. This counts the light animation, font, and procedural dark renderer; dark mode needs no image or video download.

Sk-Modernist Regular is stored as WOFF2 with its complete character set and original metrics. Regenerate it from the original font in Git with FontTools (conversion only; no runtime dependency):
```sh
git show 20e5b19:site/Sk-Modernist-Regular.otf > /tmp/Sk-Modernist-Regular.otf
uv run --no-project --with 'fonttools[woff]' fonttools ttLib.woff2 compress /tmp/Sk-Modernist-Regular.otf -o site/Sk-Modernist-Regular.woff2
```

## Backgrounds
Light mode samples a blurred region of the original animation at 15 fps. Its source is `site/light.gif` in commit `05a2325` (same blob as `3d56bf4`). Regenerate with `ffmpeg` and `avifenc`:
```sh
git show 05a2325:site/light.gif | ffmpeg -y -i pipe:0 -vf "format=gbrp,gblur=sigma=8:steps=6,crop=104:64,scale=32:16:flags=lanczos,tpad=stop=3:stop_mode=clone,tile=14x14,format=rgb24" -frames:v 1 /tmp/light-sheet.png
avifenc -q 43 -s 0 -y 444 --cicp 1/13/1 -r full /tmp/light-sheet.png site/light.avif
```
The light-mode ASCII study renders this source animation as colored JavaScript punctuation (`. , : ; = + * % { }`) on a 9x14px monospace grid. Character density follows luminance, adjacent glyphs crossfade, and source frames interpolate at 35% playback speed. The full source frame stretches to fill the viewport; there is no image layer underneath the characters. The centered text block uses the bundled Sk-Modernist Regular font, with the heading and introduction aligned to the left. The heading stays 8/3 the introduction’s font size as the block scales with the viewport, with a quieter desktop footprint and natural wrapping on phones. A small heading indent aligns the visible edges of the initial “h” and “i”. The entire greeting links to Trevor’s LinkedIn profile in a new tab, with a visible keyboard focus outline. The two introduction phrases share a line and wrap naturally on narrow screens. A feathered background-color wash softens the ASCII behind the text in light mode. “howdy.”, “i'm trevor.”, and “this is where i park my name.” fade in sequentially, each over 900ms, starting at 0ms, 950ms, and 1900ms respectively; reduced motion shows all three immediately. In light mode, mouse movement pulls nearby glyphs in its direction and increases their density and contrast; the wake decays after movement stops. Crossing strokes blend their displacement directions instead of replacing them abruptly, and intensity uses the strongest stroke rather than adding strokes together. Touch-only devices retain the ambient animation, and reduced motion disables the interaction.

Dark mode is a procedural punctuation starfield inspired by the supplied pixel-galaxy video: a midnight base, blue/cyan/mint/rose stars, and occasional pale crosses. Stars enter from all four viewport edges and corners, then shrink and fade along independent inward paths. Each has its own destination and steady speed, avoiding a common vanishing point or central pileup. Dark mode does not respond to the mouse. Staggered twinkles briefly brighten individual stars into pixel crosses with pale cores. The renderer uses the existing canvas and 30 fps lifecycle, caps the population at 1,000 stars, and needs no video, sprite sheet, or runtime dependency.

Reduced motion renders a static frame and disables interaction; hidden tabs stop rendering. Without JavaScript, the page retains its solid theme color. A missing light source also retains its theme color; the dark galaxy works independently of that image. Everything runs in `site/index.html`, with no runtime dependencies or external fonts.

## Check the ASCII backdrop
With Playwright available to Node and Chromium installed, run `node tests/ascii-backdrop.cjs`. Set `NODE_PATH` to an existing Playwright installation's `node_modules` if needed, and `CHROMIUM_PATH` if Chromium is not at `/usr/bin/chromium`. The check covers the punctuation-only renderer, both themes, desktop/phone sizes, animation, galaxy edge entry, sustained spread, sparkle flashes, and pointer independence, light-mode mouse displacement, settling, and repeated intersecting circles, reduced motion, first and repeated live theme changes without refreshing, missing images, greeting alignment, and bundled font loading. Screenshots are written to `/tmp/ascii-backdrop-*.png`.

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
