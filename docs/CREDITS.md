# Media & Map Credits

All photography and cartography used in **AUREA** is either self-hosted generated editorial imagery or properly attributed open map data. No external stock-photo hotlinks (e.g., Unsplash CDN) are loaded at runtime.

## Architectural Photography (`/public/images/*.webp`)

Every property and destination hero image is stored locally in WebP format at both `800px` and `1600px` widths (`<slug>-800.webp`, `<slug>-1600.webp`) and delivered with responsive `srcset` and `sizes` attributes.

- **Collection**: Original architectural editorial imagery generated specifically for this portfolio demonstration project (no third-party copyrighted hotel photos).
- **Destinations covered**: Lake Como, Amalfi Coast, Paris, St. Moritz, Santorini, Mallorca, Udaipur, Jaipur, Alleppey, Kyoto, Tokyo, Bali, Maldives, Seychelles, Marrakech, Cape Town, Big Sur, and Patagonia.
- **Processing**: Resized and transcoded via `scripts/optimize-images.ts` using [sharp](https://sharp.pixelplumbing.com/).

## Maps & Cartography

- Interactive destination maps are powered by [Leaflet](https://leafletjs.com/) (BSD-2-Clause License).
- Map tiles are served by [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (`© OpenStreetMap contributors`).

## Demo Data Notice

Property names, descriptions, nightly rates, loyalty points, ratings, and review counts in `src/db/seed-data.json` are **synthetic demonstration data** created solely for portfolio review.
