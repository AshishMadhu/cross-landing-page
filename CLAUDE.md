# RailwayCross landing page

The landing page is static and has no build step. While RailwayCross is in beta, show a compact beta dialog on the first visit in each tab. Close or Escape dismisses it for that tab. Keep the notice in the hero for visitors with JavaScript disabled. Describe gate status and train arrivals as estimates, and remind visitors to follow the signals at the crossing.

The shared Home preview lives in assets/screens.js and assets/app.css. Keep its countdowns, delay pill, and gate note aligned with the app. Match the visible delay FAQ to the FAQ structured data in index.html. The interactive planner preview in index.html uses the same delay pill and countdown labels. Its sample gate-down windows use the one-minute lead and four-minute clearance model.
