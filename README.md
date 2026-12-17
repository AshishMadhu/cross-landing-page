# RailwayCross landing page

Static landing page for RailwayCross (no build step). The app itself lives at https://app.railwaycross.com/.

- `index.html` – the landing page
- `assets/` – shared CSS/JS, fonts, logo
- `crossings/` – SEO pages, one per crossing (generated, see below)
- `blog/` – hand-authored guides with an index at `blog/index.html`
- `scripts/generate-seo-pages.mjs` – generates the crossing pages + `sitemap.xml`

Preview: `python -m http.server 8080` in this folder, then open http://localhost:8080.

## SEO crossing pages

Export crossing names from the `data_save_railwaycross` table (name columns only — never
latitude/longitude) to `data/crossings.csv`, then run:

```
node scripts/generate-seo-pages.mjs
```

This writes `crossings/index.html`, `crossings/<slug>/index.html` for every
row, and a fresh `sitemap.xml` that includes existing blog pages. Example export (psql prompts for the
password in your terminal):

```
psql -h localhost -p 5434 -U cross_user -d cross_backend -c "\copy (SELECT name FROM data_save_railwaycross ORDER BY name) TO 'data/crossings.csv' CSV HEADER"
```

The generator refuses to run if the CSV has any location/coordinate column.
`data/` is git-ignored; the generated pages under `crossings/` are committed.
