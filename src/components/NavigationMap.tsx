import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { renderToStaticMarkup } from 'react-dom/server';
import { Plane } from 'lucide-react';

const iconMarkup = renderToStaticMarkup(<Plane size={24} color="#0ea5e9" fill="#0ea5e9" />);

// Plane icon with dynamic rotation based on heading
const createPlaneIcon = (heading: number) => new L.DivIcon({
  html: `<div style="transform: rotate(${heading - 45}deg); display: flex; align-items: center; justify-content: center; filter: drop-shadow(0 0 4px #0ea5e9);">${iconMarkup}</div>`,
  className: 'bg-transparent border-none',
  iconSize: [24, 24],
  iconAnchor: [12, 12]
});

function MapUpdater({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    // Only pan if we moved more than a tiny bit to avoid jitter, or just smooth pan
    map.panTo(center, { animate: true, duration: 1 });
  }, [center, map]);
  return null;
}

export default function NavigationMap({ lat, lon, heading, flightId }: { lat: number, lon: number, heading: number, flightId: string }) {
  const position: [number, number] = [lat, lon];
  
  // Track history for polyline trail
  const [history, setHistory] = useState<[number, number][]>([]);

  useEffect(() => {
    // Reset history if it jumps significantly (flight change)
    setHistory(prev => {
        if (prev.length > 0) {
            const last = prev[prev.length - 1];
            const dist = Math.sqrt(Math.pow(last[0] - lat, 2) + Math.pow(last[1] - lon, 2));
            if (dist > 5) return [position];
        }
        // Store exactly the last 100 data points to create a flowing visual trail
        return [...prev.slice(-99), position];
    });
  }, [lat, lon, flightId]);

  const mapRef = React.useRef<L.Map | null>(null);
  
  useEffect(() => {
    const handleResize = () => {
      if (mapRef.current) {
        mapRef.current.invalidateSize();
      }
    };
    window.addEventListener('resize', handleResize);
    setTimeout(handleResize, 100); // trigger once after mount
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="absolute inset-0">
      <div className="absolute top-4 left-4 z-[400] bg-black/60 backdrop-blur text-[10px] font-mono px-3 py-1.5 border border-slate-700/50 text-sky-400 pointer-events-none uppercase tracking-widest shadow-lg rounded-sm">
        Tactical Nav: {flightId.replace('_', ' ')}
      </div>
      <MapContainer 
        center={position} 
        zoom={6} 
        zoomControl={false} 
        style={{ width: '100%', height: '100%', background: '#050b14' }}
        ref={mapRef}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://carto.com/attributions">CARTO</a>'
        />
        <Polyline positions={history} pathOptions={{ color: '#0ea5e9', weight: 2, dashArray: '4 4' }} />
        <Marker position={position} icon={createPlaneIcon(heading)}>
          <Popup className="font-mono text-xs custom-leaflet-popup">
            <div className="text-sky-400 font-bold mb-1">{flightId.toUpperCase()}</div>
            <div>LAT: {lat.toFixed(4)}</div>
            <div>LON: {lon.toFixed(4)}</div>
            <div>HDG: {heading.toFixed(1)}&deg;</div>
          </Popup>
        </Marker>
        <MapUpdater center={position} />
      </MapContainer>
    </div>
  );
}
