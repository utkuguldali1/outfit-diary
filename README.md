# Outfit Diary

Single-user wardrobe and daily outfit journal. Static PWA, no backend; all photos and data stay on the device (IndexedDB).

## Run locally (PC)
Double-click `start.bat` (needs Python or Node.js), it opens http://localhost:8080.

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
js/claude.js           Claude API calls (key stored locally)
js/items.js            wardrobe items + background tagging queue
js/garments.js         flat SVG garment shapes (used for the mannequin later)
js/mannequin.js        parametric mannequin silhouettes from measurements
js/profile.js          body, mannequin, inspiration, quiz, style profile data
js/ui.js               shared helpers
js/views/              wardrobe, review, item, editor, settings, profile, body, style, placeholders
```

## Stages
1. Wardrobe (done): bulk upload, Claude auto-tagging, confirm/edit.
2. Profile (done): measurements + optional photo (on-device only), mannequin presets, inspiration + quiz -> Claude style profile.
3. Daily suggestions.
4. Daily log with camera guide.
5. Monthly recap.
