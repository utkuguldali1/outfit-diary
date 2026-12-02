# Outfit Diary

Single-user wardrobe and daily outfit journal. Static PWA, no backend; all photos and data stay on the device (IndexedDB).

## Run locally (PC)
Double-click `start.bat` (needs Python or Node.js), it opens http://localhost:8080.

## Free edition
Everything runs on the phone: no Claude API, no key, no cost. Only weather is fetched (Open-Meteo, free).

## Demo data
Open http://localhost:8080/?mock=1 . Claude answers are faked and Today offers a demo closet. The Daily log tab offers demo selfies (normal, too dark, feet cut off). The Recap tab has a "Load demo month" button that fills the month with demo outfits, selfies and ratings ("Remove demo" clears them). Turn off with ?mock=0 .

## Demo (filled app)
Open the site with `?demo=1` (or tap "Try the demo closet" on the empty closet). It loads 37 real clothing photos, a mannequin, a style profile and last month's logged outfits into a separate demo database, so your own data is never touched. "Exit demo" (or `?demo=0`) goes back to your real closet.
Demo photos: [Clothing dataset](https://github.com/alexeygrigorev/clothing-dataset) by Alexey Grigorev, free for any use. Mirror selfies in the demo are drawn, not real photos.

## Structure
```
index.html             app shell + bottom tab bar
manifest.webmanifest   install-to-home-screen config
sw.js                  offline cache (bump VERSION after changes)
css/app.css            Soft Pastel design tokens + components
icons/                 app icons
js/app.js              hash router
js/db.js               IndexedDB wrapper + settings
js/image.js            on-device resize/compress
js/ai.js               on-device AI facade (no API, no key, free)
js/local/color.js      dominant colors, color names, harmony helpers
js/local/tagger.js     photo -> colors + type defaults (one-tap type picks)
js/local/style.js      quiz + inspiration colors -> style profile
js/local/engine.js     rule-based outfit engine (weather, style, colors, history, ratings)
js/items.js            wardrobe items + background tagging queue
js/garments.js         flat SVG garment shapes (used for the mannequin later)
js/mannequin.js        parametric mannequin silhouettes from measurements
js/profile.js          body, mannequin, inspiration, quiz, style profile data
js/ui.js               shared helpers
js/weather.js          Open-Meteo weather + geolocation / city search
js/stylist.js          outfit suggestion turns + quick-tap narrowing (stage 3)
js/outfits.js          outfit history + today's session
js/outfit-render.js    outfit drawn as flat SVG on the mannequin
js/mannequin3d.js      3D mannequin + outfit (Three.js, built on device); try preview3d.html
js/vendor/             Three.js r170 (MIT), vendored for offline use
js/log.js              stage 4 photos, reference photo, light check, worn outfits, ratings
js/camera.js           full-screen mirror selfie camera with body outline, distance lines, ghost overlay
js/matcher.js          on-device color match of the selfie to wardrobe items
js/recap.js            stage 5 monthly stats + missing-piece analysis
js/recap-card.js       shareable recap image card (canvas, 1080x1350)
js/demo.js             demo mode (?demo=1) with real clothing photos in demo/
js/mock.js             mock mode (?mock=1) with fake Claude answers + demo closet
js/views/              wardrobe, review, item, editor, settings, profile, body, style, placeholders
```

## Stages
1. Wardrobe (done): bulk upload, Claude auto-tagging, confirm/edit.
2. Profile (done): measurements + optional photo (on-device only), mannequin presets, inspiration + quiz -> Claude style profile.
3. Daily suggestions (done): Open-Meteo weather + style profile + history -> Claude outfit, chat to refine, flat SVG outfit on your mannequin.
4. Daily log (done): camera guide (outline, distance lines, tip card, reference ghost, dark / cut-off warnings), Claude matches pieces, confirm, thumbs up/down feeds suggestions. Every photo is kept.
5. Monthly recap (done): mirror photo collage, most-worn upper-body pieces, least-worn items, style + color breakdown, best-rated outfits, the one missing piece that unlocks the most new outfits, Claude's short note, export as a shareable PNG card.
