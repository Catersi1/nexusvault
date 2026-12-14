
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Globe, MapPin, Search, Loader2, Database, Target, Activity, List, LayoutGrid, ExternalLink } from 'lucide-react';
import { DocumentData } from '../types';
import { GeminiService } from '../services/geminiService';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { publicAsset } from '../utils/publicAsset';

// Fix default marker icon in bundlers (Vite)
const DefaultIcon = L.icon({
  iconUrl: publicAsset('vendor/leaflet/marker-icon.png'),
  iconRetinaUrl: publicAsset('vendor/leaflet/marker-icon-2x.png'),
  shadowUrl: publicAsset('vendor/leaflet/marker-shadow.png'),
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

interface Props {
  documents: DocumentData[];
  isDarkMode: boolean;
}

const LocationsView: React.FC<Props> = ({ documents, isDarkMode }) => {
  const [subTab, setSubTab] = useState<'map' | 'chronicle'>('map');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [groundedResults, setGroundedResults] = useState<any[]>([]);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.Marker[]>([]);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);

  const forensicLocations = useMemo(() => 
    documents.flatMap(doc => 
      (doc.locations ?? []).map(loc => ({ ...loc, docTitle: doc.title, isForensic: true }))
    ), [documents]
  );

  const locationsWithCoords = useMemo(() => 
    forensicLocations.filter(loc => (loc.lat !== 0 || loc.lng !== 0)), [forensicLocations]);

  const locationsKey = locationsWithCoords.map(l => `${l.lat},${l.lng},${l.name}`).join(';');

  const MAP_VIEW_KEY = 'nexus_map_view';

  function loadSavedMapView(): { center: [number, number]; zoom: number } | null {
    try {
      const raw = localStorage.getItem(MAP_VIEW_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const lat = Number(parsed?.lat ?? parsed?.center?.[0]);
      const lng = Number(parsed?.lng ?? parsed?.center?.[1]);
      const zoom = Number(parsed?.zoom);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) return null;
      if (zoom < 0 || zoom > 19) return null;
      return { center: [lat, lng], zoom: Math.round(zoom) };
    } catch {
      return null;
    }
  }

  function saveMapView(center: L.LatLng, zoom: number) {
    try {
      localStorage.setItem(MAP_VIEW_KEY, JSON.stringify({
        lat: center.lat,
        lng: center.lng,
        zoom,
      }));
    } catch (_) {}
  }

  useEffect(() => {
    if (subTab !== 'map' || !mapRef.current) return;
    const el = mapRef.current;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      markersRef.current = [];
    }
    const saved = loadSavedMapView();
    const initialCenter = saved?.center ?? [20, 0];
    const initialZoom = saved?.zoom ?? 2;

    const t = setTimeout(() => {
      if (!mapRef.current) return;
      const map = L.map(el, { center: initialCenter, zoom: initialZoom });
      const online = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (online) {
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 19,
        }).addTo(map);
      }
      mapInstanceRef.current = map;
      const markers: L.Marker[] = [];
      locationsWithCoords.forEach((loc) => {
        const lat = typeof loc.lat === 'number' ? loc.lat : 0;
        const lng = typeof loc.lng === 'number' ? loc.lng : 0;
        const marker = L.marker([lat, lng]).addTo(map);
        marker.bindPopup(
          `<div class="text-left text-sm">
            <p class="font-bold text-rose-600">${escapeHtml(loc.name)}</p>
            <p class="text-xs text-slate-500">Source: ${escapeHtml(loc.docTitle)}</p>
            <p class="text-xs font-mono text-indigo-500">${lat.toFixed(4)}, ${lng.toFixed(4)}</p>
          </div>`
        );
        markers.push(marker);
      });
      markersRef.current = markers;
      if (!saved && markers.length > 0) {
        const group = L.featureGroup(markers);
        map.fitBounds(group.getBounds().pad(0.15));
      } else if (!saved) {
        map.setView([20, 0], 2);
      }
      map.on('moveend', () => {
        saveMapView(map.getCenter(), map.getZoom());
      });
      map.invalidateSize();
      const ro = new ResizeObserver(() => map.invalidateSize());
      ro.observe(el);
      resizeObserverRef.current = ro;
    }, 100);
    return () => {
      clearTimeout(t);
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      if (mapInstanceRef.current) {
        markersRef.current.forEach(m => m.remove());
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersRef.current = [];
      }
    };
  }, [subTab, locationsKey]);

  function escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    try {
      const result = await GeminiService.searchLocationIntel(searchQuery);
      if (result.groundingChunks) {
        setGroundedResults(prev => [...result.groundingChunks, ...prev]);
      }
    } catch (err) { console.error(err); } finally { setIsSearching(false); }
  };

  return (
    <div className={`h-full w-full overflow-y-auto p-4 md:p-10 transition-colors ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-[#f8fafc] text-slate-900'}`}>
      <div className="max-w-7xl mx-auto w-full space-y-10 pb-20">
        <header className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
             <div className="p-4 bg-indigo-600 rounded-[2rem] shadow-2xl text-white"><Globe size={32} /></div>
             <div>
                <h2 className="text-3xl font-black tracking-tight">Geo-Spatial Intel</h2>
                <div className="flex items-center gap-2 mt-1">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Global Grounding Linked</p>
                </div>
             </div>
          </div>
          
          <div className={`flex p-1 rounded-2xl border ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
             <button onClick={() => setSubTab('map')} className={`flex items-center gap-2 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${subTab === 'map' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-900'}`}>
                <LayoutGrid size={14} /> Map Grid
             </button>
             <button onClick={() => setSubTab('chronicle')} className={`flex items-center gap-2 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${subTab === 'chronicle' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-slate-900'}`}>
                <List size={14} /> Signal Chronicle
             </button>
          </div>
        </header>

        {subTab === 'map' && typeof navigator !== 'undefined' && navigator.onLine === false && (
          <p className="text-sm text-amber-600">Map tiles stay unloaded while offline. Markers still use coordinates already saved in the vault.</p>
        )}

        {subTab === 'map' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
             <div className="lg:col-span-8 relative">
                <div
                  ref={mapRef}
                  className="w-full h-[500px] md:h-[600px] border rounded-[3rem] overflow-hidden bg-slate-200 dark:bg-slate-900 border-slate-300 dark:border-slate-800 z-0 relative"
                  style={{ minHeight: 400 }}
                />
                <div className="absolute bottom-4 left-4 p-3 rounded-xl bg-slate-950/90 text-white text-[10px] font-mono border border-slate-700 backdrop-blur-md z-[1000]">
                   {locationsWithCoords.length} on map · {forensicLocations.length} total in registry
                </div>
                {locationsWithCoords.length === 0 && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[999]">
                    <p className={`text-sm font-bold ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>Run Process on documents with locations to see them on the map. Locations with coordinates will appear as markers.</p>
                  </div>
                )}
             </div>
             
             <div className="lg:col-span-4 space-y-10">
                <form onSubmit={handleSearch} className="space-y-4">
                   <h3 className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-2"><Target size={14} /> Grounding Search</h3>
                   <div className="relative">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                      <input value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className={`w-full p-4 pl-12 rounded-2xl text-xs outline-none ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`} placeholder="Cross-reference global intel..." />
                   </div>
                   <button type="submit" disabled={isSearching} className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-900/20">
                      {isSearching ? <Loader2 size={16} className="animate-spin" /> : 'Ground Location'}
                   </button>
                </form>
                <div className={`p-8 border rounded-[3rem] ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
                   <h3 className="text-[10px] font-black uppercase text-slate-500 mb-6 flex items-center gap-2"><Database size={14} /> Signal Registry</h3>
                   <div className="space-y-4 max-h-[300px] overflow-y-auto pr-4 scrollbar-hide">
                      {forensicLocations.map((loc, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                           <div className="p-2 bg-rose-500/10 rounded-lg"><MapPin size={12} className="text-rose-500" /></div>
                           <div className="min-w-0">
                             <p className="text-xs font-bold truncate">{loc.name}</p>
                             <p className="text-[8px] font-bold text-slate-400 uppercase">{loc.docTitle}</p>
                           </div>
                        </div>
                      ))}
                   </div>
                </div>
             </div>
          </div>
        ) : (
          <div className={`border rounded-[3rem] p-6 md:p-12 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
             <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 mb-10 flex items-center gap-3"><Activity size={20} className="text-indigo-500" /> Grounding Signal Chronicle</h3>
             <div className="space-y-6">
                {groundedResults.map((chunk, i) => (
                  <div key={`ground-${i}`} className={`p-6 border rounded-3xl flex flex-col md:flex-row items-center justify-between transition-all hover:translate-x-1 gap-4 ${isDarkMode ? 'bg-indigo-900/10 border-indigo-500/30' : 'bg-indigo-50 border-indigo-100 shadow-sm'}`}>
                    <div className="flex items-center gap-6">
                      <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl shadow-sm text-indigo-500"><Globe size={24} /></div>
                      <div>
                        <p className="text-lg font-black tracking-tight">{chunk.maps?.title || 'Grounded Intel'}</p>
                        <a href={chunk.maps?.uri} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest mt-1 flex items-center gap-1">
                          <ExternalLink size={10} /> View on Google Maps
                        </a>
                      </div>
                    </div>
                  </div>
                ))}

                {forensicLocations.length > 0 ? forensicLocations.map((loc, i) => (
                  <div key={i} className={`p-6 border rounded-3xl flex flex-col md:flex-row items-center justify-between transition-all hover:translate-x-1 gap-4 ${isDarkMode ? 'bg-slate-800/50 border-slate-800 hover:border-indigo-500' : 'bg-slate-50 border-slate-100 hover:border-indigo-200 shadow-sm'}`}>
                     <div className="flex items-center gap-6">
                        <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl shadow-sm text-rose-500"><MapPin size={24} /></div>
                        <div>
                           <p className="text-lg font-black tracking-tight">{loc.name}</p>
                           <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Source Unit: {loc.docTitle}</p>
                        </div>
                     </div>
                     <div className="text-right">
                        <p className="text-[11px] font-mono text-indigo-500 font-bold">{loc.lat.toFixed(4)}, {loc.lng.toFixed(4)}</p>
                        <p className="text-[8px] font-black text-slate-500 uppercase tracking-widest mt-1">Verified Location Signal</p>
                     </div>
                  </div>
                )) : groundedResults.length === 0 && (
                  <div className="p-20 text-center opacity-20"><Database size={48} className="mx-auto mb-4" /><p className="font-black text-xs uppercase">No Grounding Signals Registered</p></div>
                )}
             </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LocationsView;
