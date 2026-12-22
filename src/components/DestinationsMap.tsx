import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { DestinationSummary } from '../lib/api/types.ts';

function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

interface DestinationsMapProps {
  destinations: DestinationSummary[];
  heightClass?: string;
  singleZoom?: number;
  ariaLabel?: string;
}

export function DestinationsMap({
  destinations,
  heightClass = 'h-[420px]',
  singleZoom = 9,
  ariaLabel = 'Interactive map of AUREA destinations',
}: DestinationsMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      scrollWheelZoom: false,
      zoomControl: true,
      minZoom: 2,
      maxBounds: [
        [-80, -180],
        [80, 180],
      ],
      maxBoundsViscosity: 1.0,
    }).setView([25, 18], 2);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const layer = L.layerGroup().addTo(map);
    const bounds: L.LatLngExpression[] = [];

    for (const dest of destinations) {
      const point: L.LatLngExpression = [dest.latitude, dest.longitude];
      bounds.push(point);

      const marker = L.circleMarker(point, {
        radius: destinations.length === 1 ? 9 : 7,
        fillColor: '#D4AF37',
        color: '#1A1815',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.92,
      });

      const fromLabel =
        dest.minPriceCents > 0
          ? `From $${Math.round(dest.minPriceCents / 100).toLocaleString()} / night`
          : 'Explore destination';

      const locationLabel =
        dest.region.toLowerCase() === dest.country.toLowerCase()
          ? dest.country
          : `${dest.region} · ${dest.country}`;

      const popupHtml = [
        `<div style="font-family: Manrope, system-ui, sans-serif; min-width: 170px; color: #1A1815;">`,
        `<div style="font-size: 11px; color: #8C6D14; text-transform: uppercase; letter-spacing: 0.08em;">${escapeHtml(locationLabel)}</div>`,
        `<div style="font-family: 'DM Serif Display', Georgia, serif; font-size: 17px; margin-top: 2px;">${escapeHtml(dest.name)}</div>`,
        `<div style="font-size: 12px; color: #5C564D; margin-top: 4px;">${escapeHtml(String(dest.hotelCount))} ${dest.hotelCount === 1 ? 'sanctuary' : 'sanctuaries'} · ${escapeHtml(fromLabel)}</div>`,
        `<a href="/destinations/${encodeURIComponent(dest.slug)}" style="display:inline-block; margin-top: 8px; font-size: 12px; font-weight: 600; color: #1A1815; text-decoration: underline;">View guide →</a>`,
        `</div>`,
      ].join('');

      marker.bindPopup(popupHtml);
      marker.addTo(layer);
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], singleZoom, { animate: false });
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 6 });
    } else {
      map.setView([25, 18], 2);
    }

    return () => {
      map.removeLayer(layer);
    };
  }, [destinations, singleZoom]);

  return (
    <div
      data-testid="destinations-map"
      aria-label={ariaLabel}
      role="region"
      className={`relative w-full overflow-hidden border border-[#1A1815]/12 bg-[#EFECE6] ${heightClass}`}
    >
      <div ref={containerRef} className="h-full w-full z-0" />
    </div>
  );
}
