# CGI & LookDev Images

Gallery stills are served from this origin. Nothing is picked up automatically: the catalog is the explicit `gallery` list of each project in `src/data/cgiProjects.js`.

## Adding or replacing a still
1. Put the file in the folder named after the project `slug` (for example `glass-horizon/`). Preferred format: `WebP`, 1920 px or 2560 px wide (16:9).
2. Name it `<order>_<short-kebab-title>.webp` (for example `04_dining-02.webp`).
3. Put a small copy with the same name in `thumbs/` next to it; the gallery strip loads that one.
4. Add `{ id, imageUrl }` to the project's `gallery` in `src/data/cgiProjects.js`. The order of that list is the left-to-right order of the strip.

`tests/cgi.test.js` fails if a catalog entry points to a file (or a thumbnail) that does not exist. Galleries show images only, without titles or captions.
