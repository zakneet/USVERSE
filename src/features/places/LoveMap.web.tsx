import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Polyline, TileLayer, useMap } from 'react-leaflet';
import { View } from 'react-native';
import { stickerFor } from '@/design/components/Sticker';
import { useTheme } from '@/design/theme';
import type { MemoryFolder } from '@/lib/types';

export type LoveMapProps = { folders: MemoryFolder[]; selectedId?: string | null; onSelect: (id: string) => void; height: number };

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 11);
    else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [48, 48] });
  }, [map, points]);
  return null;
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const stickerUri = (emoji: string) => {
  const src = stickerFor(emoji) as unknown;
  return typeof src === 'string' ? src : ((src as { uri?: string } | undefined)?.uri ?? null);
};

const pin = (emoji: string, color: string, selected: boolean) => {
  const uri = stickerUri(emoji);
  const inner = uri ? `<img src="${esc(uri)}" alt="" style="width:86%;height:86%;object-fit:contain"/>` : esc(emoji);
  return L.divIcon({
    className: '',
    iconSize: [selected ? 52 : 42, selected ? 52 : 42],
    iconAnchor: [selected ? 26 : 21, selected ? 26 : 21],
    html: `<div style="width:100%;height:100%;border-radius:50%;background:#fff;border:3px solid ${color};display:flex;align-items:center;justify-content:center;font-size:${selected ? 24 : 20}px;box-shadow:0 8px 18px rgba(90,45,74,.25)">${inner}</div>`,
  });
};

/** Web Love Map (Leaflet + CARTO basemap). */
export function LoveMap({ folders, selectedId, onSelect, height }: LoveMapProps) {
  const { colors, accent, dark } = useTheme();
  const pinned = useMemo(() => folders.filter((f) => f.latitude != null && f.longitude != null), [folders]);
  const points = useMemo(() => pinned.map((f) => [f.latitude!, f.longitude!] as [number, number]), [pinned]);
  const path = useMemo(() => [...pinned].sort((a, b) => a.visited_on.localeCompare(b.visited_on)).map((f) => [f.latitude!, f.longitude!] as [number, number]), [pinned]);
  return (
    <View style={{ height, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.surfaceSunken }}>
      <MapContainer center={points[0] ?? [30, 10]} zoom={points.length ? 5 : 2} style={{ height: '100%', width: '100%' }} attributionControl>
        <TileLayer
          url={`https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`}
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'
        />
        {path.length > 1 ? <Polyline positions={path} pathOptions={{ color: colors.love, weight: 3, dashArray: '6 8' }} /> : null}
        {pinned.map((f) => (
          <Marker
            key={f.id}
            position={[f.latitude!, f.longitude!]}
            icon={pin(f.emoji ?? '📍', selectedId === f.id ? colors.love : accent.base, selectedId === f.id)}
            eventHandlers={{ click: () => onSelect(f.id) }}
            title={f.title}
          />
        ))}
        <FitBounds points={points} />
      </MapContainer>
    </View>
  );
}
