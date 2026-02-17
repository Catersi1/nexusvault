
import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { 
  Plus, Link as LinkIcon, Trash2, Maximize2, 
  FileText, User, StickyNote, Network, Layers, Info, ListChecks, Pyramid, Move, Search, Database, Hash, Building
} from 'lucide-react';
import { DocumentData, CanvasNode, CanvasLink, CanvasViewMode } from '../types';

interface Props {
  documents: DocumentData[];
  nodes: CanvasNode[];
  setNodes: React.Dispatch<React.SetStateAction<CanvasNode[]>>;
  links: CanvasLink[];
  setLinks: React.Dispatch<React.SetStateAction<CanvasLink[]>>;
  isDarkMode: boolean;
}

const ForensicCanvas: React.FC<Props> = ({ documents, nodes, setNodes, links, setLinks, isDarkMode }) => {
  const [viewMode, setViewMode] = useState<CanvasViewMode>('Network');
  const [isLinking, setIsLinking] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1.0 });
  const [isPanning, setIsPanning] = useState(false);
  const lastMousePos = useRef({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);

  // THE INTELLIGENCE BANK: All potential evidence, categorized but NOT on the canvas yet
  const intelBank = useMemo(() => {
    const people = new Set<string>();
    const entities = new Set<string>();
    const keywords = new Set<string>();

    documents.forEach(doc => {
      // From manual tagging
      doc.manualSignals.forEach(sig => {
        if (sig.category === 'Person') people.add(sig.value);
        if (sig.category === 'Entity') entities.add(sig.value);
      });
      // From AI hotwords
      doc.hotWords.forEach(hw => keywords.add(hw.word));
      // From OCR results
      doc.entities.forEach(e => {
        if (e.type === 'Person') people.add(e.name);
        else entities.add(e.name);
      });
    });

    const filter = bankSearch.toLowerCase();
    return {
      people: Array.from(people).sort().filter(n => n.toLowerCase().includes(filter)),
      entities: Array.from(entities).sort().filter(n => n.toLowerCase().includes(filter)),
      keywords: Array.from(keywords).sort().filter(n => n.toLowerCase().includes(filter))
    };
  }, [documents, bankSearch]);

  const addNode = (type: CanvasNode['type'], label: string) => {
    // If it's already on the canvas, don't duplicate at the exact same spot
    if (nodes.find(n => n.label === label && n.type === type)) {
      alert("Evidence already mounted.");
      return;
    }

    const newNode: CanvasNode = {
      id: `node-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      type,
      // Mount at current center of the viewport
      x: (window.innerWidth / 2 - transform.x) / transform.scale,
      y: (window.innerHeight / 2 - transform.y) / transform.scale,
      label
    };
    setNodes(prev => [...prev, newNode]);
  };

  const handleMouseDown = (e: React.MouseEvent, id?: string) => {
    if (id) {
      if (isLinking) {
        if (isLinking !== id) setLinks(prev => [...prev, { id: `link-${Date.now()}`, sourceId: isLinking, targetId: id }]);
        setIsLinking(null);
      } else {
        setDraggingNodeId(id);
      }
    } else {
      setIsPanning(true);
    }
    lastMousePos.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const dx = e.clientX - lastMousePos.current.x;
    const dy = e.clientY - lastMousePos.current.y;
    lastMousePos.current = { x: e.clientX, y: e.clientY };

    if (draggingNodeId) {
      setNodes(prev => prev.map(n => n.id === draggingNodeId ? { 
        ...n, 
        x: n.x + dx / transform.scale, 
        y: n.y + dy / transform.scale 
      } : n));
    } else if (isPanning) {
      setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
    }
  }, [draggingNodeId, isPanning, transform.scale, setNodes]);

  const handleWheel = (e: React.WheelEvent) => {
    const scaleFactor = 0.001;
    const newScale = Math.min(Math.max(transform.scale - e.deltaY * scaleFactor, 0.1), 3);
    setTransform(prev => ({ ...prev, scale: newScale }));
  };

  const renderLinks = () => (
    <svg className="absolute inset-0 pointer-events-none w-full h-full opacity-40">
      {links.map(link => {
        const source = nodes.find(n => n.id === link.sourceId);
        const target = nodes.find(n => n.id === link.targetId);
        if (!source || !target) return null;
        return <line key={link.id} x1={source.x} y1={source.y} x2={target.x} y2={target.y} stroke="#6366f1" strokeWidth="2" strokeDasharray="6 4" />;
      })}
    </svg>
  );

  return (
    <div className={`h-full flex flex-row select-none overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>
      
      {/* INTELLIGENCE BANK SIDEBAR */}
      <aside className={`w-80 border-r flex flex-col flex-shrink-0 z-[60] transition-all ${isDarkMode ? 'bg-slate-900/95 border-slate-800' : 'bg-white border-slate-200 shadow-2xl'} backdrop-blur-xl`}>
        <div className="p-6 border-b space-y-4">
           <h3 className="text-[10px] font-black uppercase tracking-[0.3em] text-indigo-500 flex items-center gap-2">
             <Database size={14} /> Intelligence Bank
           </h3>
           <div className="relative">
              <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input 
                value={bankSearch}
                onChange={e => setBankSearch(e.target.value)}
                placeholder="Search registry signals..."
                className={`w-full p-2.5 pl-9 rounded-xl text-[9px] font-black uppercase outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}
              />
           </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-8 scrollbar-hide">
           {/* People Section */}
           <section className="space-y-2">
              <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest flex items-center justify-between">People (OCR/Manual)</h4>
              <div className="space-y-1">
                 {intelBank.people.map(name => (
                   <button key={name} onClick={() => addNode('actor', name)} className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all hover:border-indigo-500 group ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-sm'}`}>
                     <div className="p-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg"><User size={12} /></div>
                     <span className="text-[10px] font-black uppercase tracking-tight truncate">{name}</span>
                     <Plus size={10} className="ml-auto opacity-0 group-hover:opacity-100 text-indigo-500" />
                   </button>
                 ))}
              </div>
           </section>

           {/* Entity Section */}
           <section className="space-y-2">
              <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest flex items-center justify-between">Enterprise Units</h4>
              <div className="space-y-1">
                 {intelBank.entities.map(name => (
                   <button key={name} onClick={() => addNode('node', name)} className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all hover:border-indigo-500 group ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-sm'}`}>
                     <div className="p-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg"><Building size={12} /></div>
                     <span className="text-[10px] font-black uppercase tracking-tight truncate">{name}</span>
                     <Plus size={10} className="ml-auto opacity-0 group-hover:opacity-100 text-indigo-500" />
                   </button>
                 ))}
              </div>
           </section>

           {/* Keywords Section */}
           <section className="space-y-2">
              <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest flex items-center justify-between">Signal Keywords</h4>
              <div className="space-y-1">
                 {intelBank.keywords.map(name => (
                   <button key={name} onClick={() => addNode('info-bit', name)} className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all hover:border-indigo-500 group ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100 shadow-sm'}`}>
                     <div className="p-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg"><Hash size={12} /></div>
                     <span className="text-[10px] font-black uppercase tracking-tight truncate">{name}</span>
                     <Plus size={10} className="ml-auto opacity-0 group-hover:opacity-100 text-indigo-500" />
                   </button>
                 ))}
              </div>
           </section>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        <header className={`px-10 py-4 border-b flex items-center justify-between z-50 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <div>
            <h2 className="text-xl font-black tracking-tight">Forensic Concept Canvas</h2>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Scaling: {Math.round(transform.scale * 100)}% • Mount Evidence from Sidebar</p>
          </div>
          <div className="flex items-center gap-4">
             <div className={`flex p-1 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
                <button onClick={() => setViewMode('Network')} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[9px] font-black uppercase transition-all ${viewMode === 'Network' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500'}`}>
                  <Network size={14} /> Network
                </button>
                <button onClick={() => setViewMode('Pyramid')} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[9px] font-black uppercase transition-all ${viewMode === 'Pyramid' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500'}`}>
                  <Pyramid size={14} /> Layers
                </button>
             </div>
             <button onClick={() => setTransform({ x: 0, y: 0, scale: 1 })} className="p-2 border rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"><Maximize2 size={16} /></button>
          </div>
        </header>

        <div 
          ref={canvasRef}
          className="flex-1 relative overflow-hidden cursor-crosshair bg-[size:50px_50px]" 
          onMouseMove={handleMouseMove} 
          onMouseDown={(e) => handleMouseDown(e)}
          onMouseUp={() => { setDraggingNodeId(null); setIsPanning(false); }}
          onWheel={handleWheel}
        >
          {/* Spatial Grid */}
          <div 
            className="absolute inset-0 pointer-events-none opacity-[0.04]"
            style={{
              backgroundImage: `radial-gradient(${isDarkMode ? '#fff' : '#000'} 2px, transparent 2px)`,
              backgroundSize: `${50 * transform.scale}px ${50 * transform.scale}px`,
              backgroundPosition: `${transform.x}px ${transform.y}px`
            }}
          ></div>

          <div 
            className="absolute inset-0 origin-top-left transition-transform duration-75"
            style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}
          >
            {renderLinks()}
            {nodes.map(node => (
              <div 
                key={node.id} 
                className={`absolute p-5 rounded-[2rem] border-2 shadow-2xl cursor-grab active:cursor-grabbing transition-all group z-20 w-56 ${
                  isLinking === node.id ? 'border-indigo-500 ring-4 ring-indigo-500/20' : 'border-slate-300 dark:border-slate-700'
                } ${isDarkMode ? 'bg-slate-900' : 'bg-white'}`}
                style={{ left: node.x, top: node.y, transform: 'translate(-50%, -50%)' }}
                onMouseDown={(e) => { e.stopPropagation(); handleMouseDown(e, node.id); }}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 bg-indigo-500/10 text-indigo-500 rounded-xl">
                      {node.type === 'doc' ? <FileText size={16} /> : node.type === 'actor' ? <User size={16} /> : node.type === 'info-bit' ? <Info size={16} /> : <StickyNote size={16} />}
                  </div>
                  <div className="flex gap-2">
                      <button onClick={(e) => { e.stopPropagation(); setIsLinking(node.id === isLinking ? null : node.id); }} className="p-1 hover:text-indigo-500 transition-colors"><LinkIcon size={14} /></button>
                      <button onClick={(e) => { e.stopPropagation(); setNodes(prev => prev.filter(n => n.id !== node.id)); }} className="p-1 hover:text-rose-500 transition-colors opacity-0 group-hover:opacity-100"><Trash2 size={14} /></button>
                  </div>
                </div>
                <p className="text-xs font-black uppercase tracking-tight truncate leading-tight">{node.label}</p>
                <p className="text-[7px] font-black uppercase text-slate-500 tracking-widest mt-1">{node.type}</p>
              </div>
            ))}
          </div>

          <div className="absolute bottom-10 left-1/2 -translate-x-1/2 px-8 py-3 bg-slate-950/90 backdrop-blur-md rounded-full border border-slate-800 text-[9px] font-black uppercase tracking-[0.3em] text-white/70 pointer-events-none shadow-2xl">
            Drag Space to Pan • Wheel to Zoom • Manual Mounting Active
          </div>
        </div>
      </div>
    </div>
  );
};

export default ForensicCanvas;
