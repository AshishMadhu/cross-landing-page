# RailwayCross landing page

The landing page is static and has no build step. While RailwayCross is in beta, show a compact beta dialog on the first visit in each tab. Close or Escape dismisses it for that tab. Keep the notice in the hero for visitors with JavaScript disabled. Describe gate status and train arrivals as estimates, and remind visitors to follow the signals at the crossing.

The shared Home preview lives in assets/screens.js and assets/app.css. Keep its countdowns, delay pill, and gate note aligned with the app. Match the visible delay FAQ to the FAQ structured data in index.html. The interactive planner preview in index.html uses the same delay pill and countdown labels. Its sample gate-down windows use the one-minute lead and four-minute clearance model.

The blog is hand-authored static HTML under blog/, with a topic list at blog/index.html and cover images in assets/blog/. The blog uses assets/seo.css for the layout shared with crossing pages and assets/blog.css for the guide cards and article layout. Keep each post’s canonical URL, BlogPosting metadata, and closing app link aligned with the page. Add new posts to the blog index and sitemap.xml. The crossing generator discovers blog pages in its output directory when it rewrites the sitemap. Keep blog assets and internal links relative for direct file previews. The shared script adds index.html to relative directory links only under file://.

Keep Instagram memes and captions in marketing/instagram/. Place assets/logo.png on new memes and export them as 1080 × 1350 PNGs.
