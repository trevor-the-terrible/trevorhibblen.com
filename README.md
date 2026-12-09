# trevorhibblen.com

A single static page. Everything served lives in `site/`; there is no build step.

## Run local
Requires [PDM](https://pdm-project.org/). `pdm dev` serves `site/` on http://localhost:4321 and reloads the browser when a file in `site/` changes.
```sh
pdm install
pdm dev
```

## Title font
The `@font-face` in `site/index.html` inlines a base64 `woff2` subset of [Inter](https://github.com/rsms/inter) pinned to weight 400 and the characters in the `<h1>` (keeping `kern` and the `opsz` axis, dropping unused layout features and alternate glyphs). After changing that text, regenerate and re-inline it from `ae717c1:public/fonts/Inter-VariableFont_opsz,wght.ttf` (requires `fonttools` and `brotli`):
```sh
git show ae717c1:public/fonts/Inter-VariableFont_opsz,wght.ttf > /tmp/inter.ttf
fonttools varLib.instancer /tmp/inter.ttf wght=400 -o /tmp/inter-400.ttf
pyftsubset /tmp/inter-400.ttf --text='<all h1 text>' --layout-features='kern' --no-hinting --name-IDs='1,2,4,6' --drop-tables+=DSIG --flavor=woff2 --output-file=/tmp/title.woff2
base64 -w0 /tmp/title.woff2
```
Optional further size cut (~1.6 KB smaller, slightly tighter tracking on the 14px tagline/tooltip): also pin `opsz=32` in the `varLib.instancer` step (`wght=400 opsz=32`).

## Backgrounds
The page only ever shows a small, heavily blurred region of each background animation, so `site/` keeps just that region at original source speed (15 fps light, 10 fps dark). The sources are `site/light.gif` and `site/dark.gif` in commit `05a2325` (same blobs as `3d56bf4`). Regenerate with `ffmpeg` (built with `libwebp`) and `avifenc`:
```sh
git show 05a2325:site/light.gif | ffmpeg -y -i pipe:0 -vf "format=gbrp,gblur=sigma=8:steps=6,crop=104:64,scale=32:16:flags=lanczos,tpad=stop=3:stop_mode=clone,tile=14x14,format=rgb24" -frames:v 1 /tmp/light-sheet.png
avifenc -q 43 -s 0 -y 444 --cicp 1/13/1 -r full /tmp/light-sheet.png site/light.avif
git show 05a2325:site/dark.gif | ffmpeg -y -i pipe:0 -vf "crop=28:22:90:100,format=rgba,pad=220:220:90:100:color=black@0" -fps_mode passthrough -c:v libwebp_anim -lossless 1 -compression_level 6 -loop 0 site/dark.webp
```
The light sprite sheet (`14x14` grid of `32x16` tiles for 193 frames) renders on a `<canvas>` at exact 25x up to `2600x1600` CSS px (uniformly zooming past that; without JavaScript, light mode falls back to the solid `body` background color). Its dimensions, the `?v=` cache-busting query string, and the `.background.light` / `.background.dark` rules in `site/index.html` are tied together; change them together.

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
