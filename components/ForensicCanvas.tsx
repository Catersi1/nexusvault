
import React, { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import {
  Plus, Link as LinkIcon, Trash2, Maximize2,
  FileText, User, StickyNote, Network, Pyramid, Info, Search, Database, Hash, Building,
  GitBranch, ListOrdered, BookOpen, Brain, Image, Circle, Square, Diamond, Zap, LayoutGrid
} from 'lucide-react';
import { ForceGraph2D } from 'react-force-graph';
import { DocumentData, CanvasNode, CanvasLink, CanvasViewMode, CanvasGraphType, CanvasNodeShape, ForensicWiki } from '../types';
import { loadRegistryHidden } from '../services/registryHidden';
import { addManualDirectedEdge, deserializeGraph, getGraphData, type SerializedGraphState } from '../services/GraphService';
import TypedRelationsButton from './TypedRelationsButton';

const GRAPH_TABS: { id: CanvasGraphType; label: string; icon: React.ReactNode }[] = [
  { id: 'forensic', label: 'Evidence Board', icon: <Database size={14} /> },
  { id: 'process', label: 'Process Flow', icon: <ListOrdered size={14} /> },
  { id: 'org', label: 'Org Chart', icon: <GitBranch size={14} /> },
  { id: 'story', label: 'Story Map', icon: <BookOpen size={14} /> },
  { id: 'mindmap', label: 'Mind Map', icon: <Brain size={14} /> },
  { id: 'visualstory', label: 'Visual Story', icon: <Image size={14} /> },
];

const SEVEN_POINT_STRUCTURE = [
  'Hook',
  'Plot Point 1',
  'Pinch 1',
  'Midpoint',
  'Pinch 2',
  'Plot Point 2',
  'Resolution',
];

const HEROS_JOURNEY = [
  'Ordinary World', 'Call to Adventure', 'Refusal', 'Meeting Mentor',
  'Cross Threshold', 'Tests & Allies', 'Approach', 'Ordeal',
  'Reward', 'Road Back', 'Resurrection', 'Return',
];

interface Props {
  documents: DocumentData[];
  nodes: CanvasNode[];
  setNodes: React.Dispatch<React.SetStateAction<CanvasNode[]>>;
  links: CanvasLink[];
  setLinks: React.Dispatch<React.SetStateAction<CanvasLink[]>>;
  isDarkMode: boolean;
  graphSerialized?: SerializedGraphState | null;
  onGraphChange?: (graph: SerializedGraphState | null) => void;
  wikis?: ForensicWiki[];
  onBuildGraph?: () => void;
  autoGraphEnabled?: boolean;
}

const ForensicCanvas: React.FC<Props> = ({ documents, nodes, setNodes, links, setLinks, isDarkMode, graphSerialized = null, onGraphChange, wikis = [], onBuildGraph, autoGraphEnabled }) => {
  const [graphType, setGraphType] = useState<CanvasGraphType>('forensic');
  const [viewMode, setViewMode] = useState<CanvasViewMode>('Network');
  const [isLinking, setIsLinking] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  const [graphSearch, setGraphSearch] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  /** Evidence Board (ForceGraph): two-click manual linking */
  const [forensicConnectMode, setForensicConnectMode] = useState(false);
  const [forensicLinkSourceId, setForensicLinkSourceId] = useState<string | null>(null);
  const [manualEdgeType, setManualEdgeType] = useState('related');
  const forceGraphRef = useRef<{ d3ReheatSimulation?: () => void } | null>(null);

  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1.0 });
  const [isPanning, setIsPanning] = useState(false);
  const lastMousePos = useRef({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);

  const centerX = () => (typeof window !== 'undefined' ? window.innerWidth / 2 - transform.x : 400) / transform.scale;
  const centerY = () => (typeof window !== 'undefined' ? window.innerHeight / 2 - transform.y : 300) / transform.scale;

  const currentNodes = useMemo(() =>
    nodes.filter(n => (n.graphType ?? 'forensic') === graphType),
    [nodes, graphType]
  );
  const currentLinks = useMemo(() =>
    links.filter(l => (l.graphType ?? 'forensic') === graphType),
    [links, graphType]
  );

  const graphData = useMemo(() => {
    const g = deserializeGraph(graphSerialized ?? null);
    return getGraphData(g);
  }, [graphSerialized]);

  const graphSearchLower = (graphSearch || '').trim().toLowerCase();
  const highlightNodes = useMemo(() => {
    if (!graphSearchLower) return new Set<string>();
    return new Set(graphData.nodes.filter(n => (n.label as string)?.toLowerCase().includes(graphSearchLower) || (n.type as string)?.toLowerCase().includes(graphSearchLower)).map(n => n.id as string));
  }, [graphData.nodes, graphSearchLower]);
  const highlightLinks = useMemo(() => {
    if (!graphSearchLower) return new Set<string>();
    return new Set(graphData.links.filter(l => (l.type as string)?.toLowerCase().includes(graphSearchLower)).map(l => `${l.source}-${l.target}`));
  }, [graphData.links, graphSearchLower]);

  const selectedNode = selectedNodeId ? graphData.nodes.find(n => n.id === selectedNodeId) : null;
  const linkedDocIds = (selectedNode?.evidenceDocIds as string[] | undefined) || [];
  const wiki = selectedNodeId && wikis?.find(w => (w.name || '').trim().toLowerCase().replace(/\s+/g, '_') === selectedNodeId);

  useEffect(() => {
    if (!forensicConnectMode) setForensicLinkSourceId(null);
  }, [forensicConnectMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setForensicLinkSourceId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleForensicNodeClick = useCallback((rawId: string | undefined) => {
    const id = rawId ?? '';
    if (!id) return;
    if (graphType === 'forensic' && forensicConnectMode && onGraphChange) {
      if (!forensicLinkSourceId) {
        setForensicLinkSourceId(id);
        setSelectedNodeId(id);
        return;
      }
      if (forensicLinkSourceId === id) {
        setForensicLinkSourceId(null);
        return;
      }
      const before = graphSerialized ?? null;
      const relType = manualEdgeType.trim() || 'related';
      const next = addManualDirectedEdge(before, forensicLinkSourceId, id, relType);
      if (next !== before) {
        onGraphChange(next);
        setForensicLinkSourceId(null);
        setSelectedNodeId(id);
      } else {
        window.alert('Could not add that link. Build the graph first (sidebar), pick two different nodes, or a link in that direction may already exist.');
        setForensicLinkSourceId(null);
      }
      return;
    }
    setSelectedNodeId(id);
  }, [graphType, forensicConnectMode, onGraphChange, forensicLinkSourceId, graphSerialized, manualEdgeType]);

  const intelBank = useMemo(() => {
    const hidden = loadRegistryHidden();
    const people = new Set<string>();
    const entities = new Set<string>();
    const keywords = new Set<string>();
    documents.forEach(doc => {
      (doc.manualSignals ?? []).forEach(sig => {
        if (hidden.has(sig.value)) return;
        if (sig.category === 'Person') people.add(sig.value);
        if (sig.category === 'Entity') entities.add(sig.value);
      });
      (doc.hotWords ?? []).forEach(hw => keywords.add(hw.word));
      (doc.entities ?? []).forEach(e => {
        if (hidden.has(e.name)) return;
        if (e.type === 'Person') people.add(e.name);
        else entities.add(e.name);
      });
    });
    const filter = bankSearch.toLowerCase();
    return {
      people: Array.from(people).sort().filter(n => n.toLowerCase().includes(filter)),
      entities: Array.from(entities).sort().filter(n => n.toLowerCase().includes(filter)),
      keywords: Array.from(keywords).sort().filter(n => n.toLowerCase().includes(filter)),
    };
  }, [documents, bankSearch]);

  const addNode = useCallback((type: CanvasNode['type'], label: string, shape?: CanvasNodeShape) => {
    const g = graphType;
    if (g === 'forensic' && nodes.some(n => n.label === label && (n.graphType ?? 'forensic') === 'forensic')) {
      alert('Evidence already mounted.');
      return;
    }
    const newNode: CanvasNode = {
      id: `node-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      type,
      x: centerX(),
      y: centerY(),
      label,
      graphType: g,
      ...(shape && { shape }),
    };
    setNodes(prev => [...prev, newNode]);
  }, [graphType, nodes, transform, setNodes]);

  const addLinkedSequence = useCallback((labels: string[], shape: CanvasNodeShape = 'rounded') => {
    const g = graphType;
    const step = 220;
    const newNodes: CanvasNode[] = [];
    const newLinks: CanvasLink[] = [];
    labels.forEach((label, i) => {
      const id = `node-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 5)}`;
      newNodes.push({
        id,
        type: 'node',
        x: centerX() + i * step - (labels.length - 1) * step / 2,
        y: centerY(),
        label,
        graphType: g,
        shape,
      });
      if (i > 0) newLinks.push({ id: `link-${Date.now()}-${i}`, sourceId: newNodes[i - 1].id, targetId: id, graphType: g });
    });
    setNodes(prev => [...prev, ...newNodes]);
    setLinks(prev => [...prev, ...newLinks]);
  }, [graphType, transform, setNodes, setLinks]);

  const addStoryMapVertical = useCallback((labels: string[]) => {
    const g = graphType;
    const step = 140;
    const newNodes: CanvasNode[] = [];
    const newLinks: CanvasLink[] = [];
    labels.forEach((label, i) => {
      const id = `node-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 5)}`;
      newNodes.push({
        id,
        type: 'note',
        x: centerX(),
        y: centerY() + i * step - (labels.length - 1) * step / 2,
        label,
        graphType: g,
        shape: 'rounded',
      });
      if (i > 0) newLinks.push({ id: `link-${Date.now()}-${i}`, sourceId: newNodes[i - 1].id, targetId: id, graphType: g });
    });
    setNodes(prev => [...prev, ...newNodes]);
    setLinks(prev => [...prev, ...newLinks]);
  }, [graphType, transform, setNodes, setLinks]);

  const addMindMapCentral = useCallback((label: string) => {
    const g = graphType;
    const id = `node-${Date.now()}-central`;
    const newNode: CanvasNode = {
      id,
      type: 'node',
      x: centerX(),
      y: centerY(),
      label: label || 'Central idea',
      graphType: g,
      shape: 'oval',
      size: 28,
    };
    setNodes(prev => [...prev, newNode]);
  }, [graphType, transform, setNodes]);

  const handleMouseDown = (e: React.MouseEvent, id?: string) => {
    if (id) {
      if (isLinking) {
        if (isLinking !== id) {
          setLinks(prev => [...prev, { id: `link-${Date.now()}`, sourceId: isLinking, targetId: id, graphType }]);
        }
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
      setNodes(prev => prev.map(n => n.id === draggingNodeId ? { ...n, x: n.x + dx / transform.scale, y: n.y + dy / transform.scale } : n));
    } else if (isPanning) {
      setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
    }
  }, [draggingNodeId, isPanning, transform.scale, setNodes]);

  const handleWheel = (e: React.WheelEvent) => {
    const newScale = Math.min(Math.max(transform.scale - e.deltaY * 0.001, 0.1), 3);
    setTransform(prev => ({ ...prev, scale: newScale }));
  };

  const deleteNode = useCallback((id: string) => {
    setNodes(prev => prev.filter(n => n.id !== id));
    setLinks(prev => prev.filter(l => l.sourceId !== id && l.targetId !== id));
  }, [setNodes, setLinks]);

  const renderLinks = () => (
    <svg className="absolute inset-0 pointer-events-none w-full h-full opacity-40">
      {currentLinks.map(link => {
        const source = currentNodes.find(n => n.id === link.sourceId);
        const target = currentNodes.find(n => n.id === link.targetId);
        if (!source || !target) return null;
        return <line key={link.id} x1={source.x} y1={source.y} x2={target.x} y2={target.y} stroke="#6366f1" strokeWidth="2" strokeDasharray="6 4" />;
      })}
    </svg>
  );

  const nodeShapeClass = (shape?: CanvasNodeShape) => {
    switch (shape) {
      case 'oval': return 'rounded-full';
      case 'diamond': return 'rotate-45';
      case 'rounded': return 'rounded-2xl';
      case 'box': return 'rounded-lg';
      default: return 'rounded-[2rem]';
    }
  };

  return (
    <div className={`h-full flex flex-row select-none overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'}`}>

      {/* SIDEBAR: mode-specific tools */}
      <aside className={`w-80 border-r flex flex-col flex-shrink-0 z-[60] ${isDarkMode ? 'bg-slate-900/95 border-slate-800' : 'bg-white border-slate-200 shadow-2xl'} backdrop-blur-xl`}>
        <div className="p-4 border-b">
          <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-500 mb-3">Canvas tools</h3>
          <div className="flex flex-wrap gap-2">
            {GRAPH_TABS.map(tab => (
              <button
                key={tab.id}
                onClick={() => setGraphType(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[9px] font-black uppercase border transition-all ${
                  graphType === tab.id ? 'bg-indigo-600 text-white border-indigo-500' : isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600' : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-indigo-300'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-6 scrollbar-hide">
          {graphType === 'forensic' && (
            <>
              {onBuildGraph && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={onBuildGraph}
                    className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-[9px] font-black uppercase border transition-all ${isDarkMode ? 'bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-500' : 'bg-indigo-600 text-white border-indigo-500 hover:bg-indigo-500'}`}
                  >
                    <Zap size={14} /> Build Graph
                  </button>
                  <p className="text-[8px] text-slate-500">Entities + relations from all docs</p>
                </div>
              )}
              <TypedRelationsButton
                documents={documents}
                graphSerialized={graphSerialized}
                onGraphChange={onGraphChange}
                isDarkMode={isDarkMode}
              />
              <div className={`rounded-xl border p-3 space-y-2 ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-indigo-50/80 border-indigo-100'}`}>
                <p className="text-[9px] font-black uppercase text-violet-500 tracking-widest">Manual links</p>
                <p className="text-[8px] text-slate-500 leading-relaxed">
                  Use <span className="font-black text-slate-600 dark:text-slate-300">Connect</span> in the header, set an optional relation label, then click <span className="font-black">source → target</span> on the graph. Esc clears the pending source.
                </p>
              </div>
              <div className="relative">
                <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  value={graphSearch}
                  onChange={e => setGraphSearch(e.target.value)}
                  placeholder="Filter nodes or link types..."
                  className={`w-full p-2.5 pl-9 rounded-xl text-[9px] font-black uppercase outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}
                />
              </div>
              <div className="relative">
                <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  value={bankSearch}
                  onChange={e => setBankSearch(e.target.value)}
                  placeholder="Search registry..."
                  className={`w-full p-2.5 pl-9 rounded-xl text-[9px] font-black uppercase outline-none border ${isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-slate-50 border-slate-200'}`}
                />
              </div>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">People</h4>
                {intelBank.people.slice(0, 20).map(name => (
                  <button key={name} onClick={() => addNode('actor', name)} className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all hover:border-indigo-500 group ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                    <User size={12} className="text-indigo-500" /><span className="text-[10px] font-black truncate">{name}</span><Plus size={10} className="ml-auto opacity-0 group-hover:opacity-100 text-indigo-500" />
                  </button>
                ))}
              </section>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Entities</h4>
                {intelBank.entities.slice(0, 20).map(name => (
                  <button key={name} onClick={() => addNode('node', name)} className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all hover:border-indigo-500 group ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                    <Building size={12} className="text-indigo-500" /><span className="text-[10px] font-black truncate">{name}</span><Plus size={10} className="ml-auto opacity-0 group-hover:opacity-100 text-indigo-500" />
                  </button>
                ))}
              </section>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Keywords</h4>
                {intelBank.keywords.slice(0, 15).map(name => (
                  <button key={name} onClick={() => addNode('info-bit', name)} className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-3 transition-all hover:border-indigo-500 group ${isDarkMode ? 'bg-slate-950/50 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                    <Hash size={12} className="text-indigo-500" /><span className="text-[10px] font-black truncate">{name}</span><Plus size={10} className="ml-auto opacity-0 group-hover:opacity-100 text-indigo-500" />
                  </button>
                ))}
              </section>
            </>
          )}

          {graphType === 'process' && (
            <>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Quick templates</h4>
                <button
                  onClick={() => addLinkedSequence(['Start', 'Validate', 'Process', 'Review', 'End'], 'oval')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Generic flow (Start → End)</span>
                </button>
                <button
                  onClick={() => addLinkedSequence(['Intake', 'Assess', 'Approve', 'Execute'], 'rounded')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Approval workflow</span>
                </button>
                <button
                  onClick={() => addLinkedSequence(['Discover', 'Design', 'Develop', 'Test', 'Launch'], 'rounded')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Project lifecycle</span>
                </button>
              </section>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Shapes</h4>
                <div className="flex flex-wrap gap-2">
                  {(['oval', 'box', 'rounded', 'diamond'] as CanvasNodeShape[]).map(shape => (
                    <button
                      key={shape}
                      onClick={() => addNode('node', shape === 'oval' ? 'Start / End' : shape === 'diamond' ? 'Decision' : 'Step', shape)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}
                    >
                      {shape === 'oval' && <Circle size={14} />}
                      {shape === 'box' && <Square size={14} />}
                      {shape === 'diamond' && <Diamond size={14} />}
                      {shape === 'rounded' && <StickyNote size={14} />}
                      <span className="text-[9px] font-bold capitalize">{shape}</span>
                    </button>
                  ))}
                </div>
                <p className="text-[9px] text-slate-500">
                  Drag shapes into place and use the link tool to connect steps and decisions.
                </p>
              </section>
            </>
          )}

          {graphType === 'org' && (
            <>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Org chart templates</h4>
                <button
                  onClick={() => addLinkedSequence(['CEO', 'VP', 'Manager', 'IC'], 'box')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Linear: CEO → VP → Manager → IC</span>
                </button>
                <button
                  onClick={() => addLinkedSequence(['Board', 'CEO', 'Leadership Team'], 'box')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <GitBranch size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Top: Board → CEO → Leadership</span>
                </button>
                <button
                  onClick={() => addLinkedSequence(['Department A Lead', 'Team A1', 'Team A2'], 'box')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <GitBranch size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Department pod (lead + 2 teams)</span>
                </button>
              </section>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Custom nodes</h4>
                <button
                  onClick={() => addNode('node', 'Role / Name', 'box')}
                  className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}
                >
                  <Square size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Add single role box</span>
                </button>
                <p className="text-[9px] text-slate-500">
                  Drag roles into place and use the link tool on each node to connect reporting lines.
                </p>
              </section>
            </>
          )}

          {graphType === 'story' && (
            <>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Story structure</h4>
                <button onClick={() => addStoryMapVertical(SEVEN_POINT_STRUCTURE)} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <BookOpen size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Seven-Point Structure</span>
                </button>
                <p className="text-[9px] text-slate-500">Hook → Plot 1 → Pinch 1 → Midpoint → Pinch 2 → Plot 2 → Resolution</p>
                <button onClick={() => addStoryMapVertical(['Act I', 'Act II', 'Act III'])} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Three-act spine</span>
                </button>
                <button onClick={() => addStoryMapVertical(['Setup', 'Rising Action', 'Climax', 'Falling Action', 'Denouement'])} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Classic plot arc</span>
                </button>
                <button onClick={() => addNode('note', 'Scene / Beat', 'rounded')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <StickyNote size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Add scene node</span>
                </button>
              </section>
            </>
          )}

          {graphType === 'mindmap' && (
            <>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Mind map</h4>
                <button onClick={() => addMindMapCentral('')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <Brain size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Add central idea (oval)</span>
                </button>
                <button onClick={() => addMindMapCentral('Character')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <User size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Character map center</span>
                </button>
                <button onClick={() => addNode('node', 'Branch idea', 'rounded')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <Plus size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Add branch node</span>
                </button>
                <button onClick={() => addLinkedSequence(['Why?', 'Who?', 'Where?', 'When?', 'How?'], 'rounded')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <Hash size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">5W question branches</span>
                </button>
                <p className="text-[9px] text-slate-500">Use link tool on canvas to connect branches to center.</p>
              </section>
            </>
          )}

          {graphType === 'visualstory' && (
            <>
              <section className="space-y-2">
                <h4 className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Visual storytelling</h4>
                <button onClick={() => addStoryMapVertical(HEROS_JOURNEY)} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <Image size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Hero&apos;s Journey (12 beats)</span>
                </button>
                <button onClick={() => addLinkedSequence(['Before', 'Change', 'After'], 'rounded')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Before / After</span>
                </button>
                <button onClick={() => addLinkedSequence(['Problem', 'Solution', 'Outcome'], 'rounded')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <ListOrdered size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Problem – Solution</span>
                </button>
                <button onClick={() => addLinkedSequence(['Hook', 'Conflict', 'Climax', 'Resolution'], 'rounded')} className={`w-full text-left p-3 rounded-xl border flex items-center gap-3 ${isDarkMode ? 'bg-slate-800 border-slate-700 hover:border-indigo-500' : 'bg-slate-50 border-slate-200 hover:border-indigo-400'}`}>
                  <BookOpen size={16} className="text-indigo-500" />
                  <span className="text-[10px] font-black">Simple story arc</span>
                </button>
                <p className="text-[9px] text-slate-500">
                  Use these as visual story \"lanes\" and attach screenshots, quotes, or notes as separate nodes.
                </p>
              </section>
            </>
          )}
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        <header className={`px-6 py-3 border-b flex items-center justify-between z-50 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <div>
            <h2 className="text-lg font-black tracking-tight">Canvas · {GRAPH_TABS.find(t => t.id === graphType)?.label}</h2>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
              {graphType === 'forensic'
                ? forensicConnectMode
                  ? forensicLinkSourceId
                    ? 'Connect mode: click the target node · Esc clears source'
                    : 'Connect mode: click the source node first'
                  : 'Knowledge graph · Connect (header) to draw links · Build Graph in sidebar'
                : `Scale ${Math.round(transform.scale * 100)}% · Pan & zoom · Link nodes with link tool`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {graphType === 'forensic' && (
              <>
                <button
                  type="button"
                  onClick={() => setForensicConnectMode(v => !v)}
                  title="Click two nodes in order to add a directed link"
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[9px] font-black uppercase transition-colors ${
                    forensicConnectMode
                      ? 'bg-violet-600 text-white border-violet-500 shadow-lg shadow-violet-500/20'
                      : isDarkMode
                        ? 'border-slate-600 text-slate-300 hover:bg-violet-500/10 border-violet-500/40'
                        : 'border-slate-200 text-slate-600 hover:bg-violet-50 border-violet-300'
                  }`}
                >
                  <LinkIcon size={12} /> Connect
                </button>
                <label className={`flex items-center gap-1.5 text-[9px] font-bold uppercase ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                  <span className="hidden sm:inline">Rel.</span>
                  <input
                    value={manualEdgeType}
                    onChange={e => setManualEdgeType(e.target.value)}
                    placeholder="related"
                    className={`w-24 px-2 py-1 rounded-md border text-[10px] font-semibold normal-case outline-none focus:ring-1 focus:ring-violet-500 ${
                      isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
                    }`}
                    title="Label stored on the new edge (e.g. works_for, related)"
                  />
                </label>
                <button onClick={() => forceGraphRef.current?.d3ReheatSimulation?.()} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[9px] font-black uppercase hover:bg-indigo-500/20 border-indigo-500/50" title="Re-run force layout"><LayoutGrid size={12} /> Auto-layout</button>
              </>
            )}
            <div className={`flex p-1 rounded-xl border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-slate-50 border-slate-200'}`}>
              <button onClick={() => setViewMode('Network')} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase ${viewMode === 'Network' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}><Network size={12} /> Network</button>
              <button onClick={() => setViewMode('Pyramid')} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase ${viewMode === 'Pyramid' ? 'bg-indigo-600 text-white' : 'text-slate-500'}`}><Pyramid size={12} /> Layers</button>
            </div>
            <button onClick={() => setTransform({ x: 0, y: 0, scale: 1 })} className="p-2 border rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"><Maximize2 size={16} /></button>
          </div>
        </header>

        {graphType === 'forensic' ? (
          <div className="flex-1 flex min-h-0 relative">
            <div ref={canvasRef} className="flex-1 min-w-0 min-h-0" style={{ width: '100%', height: '100%' }}>
              <ForceGraph2D
                ref={forceGraphRef}
                graphData={graphData}
                nodeId="id"
                nodeLabel={(n: { label?: string }) => (n as { label?: string }).label ?? ''}
                nodeColor={(n: { id?: string; color?: string }) => {
                  const id = (n as { id: string }).id;
                  if (forensicConnectMode && forensicLinkSourceId && id === forensicLinkSourceId) return '#a78bfa';
                  return (n as { color?: string }).color ?? (isDarkMode ? '#94a3b8' : '#64748b');
                }}
                nodeVisibility={(n: { id?: string }) => !graphSearchLower || highlightNodes.has((n as { id: string }).id)}
                linkVisibility={(l: { source?: string; target?: string; type?: string }) => !graphSearchLower || highlightLinks.has(`${(l as { source: string }).source}-${(l as { target: string }).target}`)}
                linkColor={() => isDarkMode ? 'rgba(148,163,184,0.4)' : 'rgba(100,116,139,0.4)'}
                onNodeClick={(n: { id?: string }) => handleForensicNodeClick((n as { id?: string }).id)}
                backgroundColor={isDarkMode ? '#0f172a' : '#f8fafc'}
              />
            </div>
            {selectedNode && (
              <div className={`w-80 border-l flex flex-col overflow-hidden flex-shrink-0 ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className="p-3 border-b flex items-center justify-between">
                  <h4 className="text-[10px] font-black uppercase text-indigo-500">Node details</h4>
                  <button onClick={() => setSelectedNodeId(null)} className="p-1.5 text-slate-400 hover:text-rose-500"><Trash2 size={12} /></button>
                </div>
                <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[11px]">
                  <p className="font-bold truncate" title={selectedNode.label as string}>{selectedNode.label}</p>
                  <p className="text-[9px] font-black text-slate-500 uppercase">{selectedNode.type}</p>
                  {wiki?.bio && <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{wiki.bio}</p>}
                  {linkedDocIds.length > 0 && (
                    <div>
                      <p className="text-[9px] font-black text-slate-500 uppercase mb-1">Linked docs</p>
                      <ul className="space-y-1">
                        {linkedDocIds.slice(0, 10).map(docId => {
                          const d = documents.find(doc => doc.id === docId);
                          return <li key={docId} className="truncate" title={d?.title}>{d?.title?.replace(/^.*[/\\]/, '') ?? docId}</li>;
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
        <div
          ref={canvasRef}
          className="flex-1 relative overflow-hidden cursor-crosshair"
          onMouseMove={handleMouseMove}
          onMouseDown={e => handleMouseDown(e)}
          onMouseUp={() => { setDraggingNodeId(null); setIsPanning(false); }}
          onWheel={handleWheel}
        >
          <div
            className="absolute inset-0 pointer-events-none opacity-[0.04]"
            style={{
              backgroundImage: `radial-gradient(${isDarkMode ? '#fff' : '#000'} 2px, transparent 2px)`,
              backgroundSize: `${50 * transform.scale}px ${50 * transform.scale}px`,
              backgroundPosition: `${transform.x}px ${transform.y}px`,
            }}
          />
          <div
            className="absolute inset-0 origin-top-left transition-transform duration-75"
            style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}
          >
            {renderLinks()}
            {currentNodes.map(node => (
              <div
                key={node.id}
                className={`absolute p-4 border-2 shadow-xl cursor-grab active:cursor-grabbing transition-all group z-20 min-w-[140px] max-w-[220px] ${nodeShapeClass(node.shape)} ${
                  isLinking === node.id ? 'border-indigo-500 ring-4 ring-indigo-500/20' : 'border-slate-300 dark:border-slate-700'
                } ${node.shape === 'diamond' ? 'flex items-center justify-center' : ''} ${isDarkMode ? 'bg-slate-900' : 'bg-white'}`}
                style={{
                  left: node.x,
                  top: node.y,
                  transform: node.shape === 'diamond' ? 'translate(-50%, -50%) rotate(-45deg)' : 'translate(-50%, -50%)',
                  width: node.shape === 'diamond' ? 100 : undefined,
                  height: node.shape === 'diamond' ? 100 : undefined,
                }}
                onMouseDown={e => { e.stopPropagation(); handleMouseDown(e, node.id); }}
              >
                <div className={node.shape === 'diamond' ? 'rotate-45' : ''}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="p-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg flex-shrink-0">
                      {node.type === 'doc' ? <FileText size={14} /> : node.type === 'actor' ? <User size={14} /> : node.type === 'info-bit' ? <Info size={14} /> : <StickyNote size={14} />}
                    </div>
                    <div className="flex gap-1">
                      <button onClick={e => { e.stopPropagation(); setIsLinking(isLinking === node.id ? null : node.id); }} className="p-1 hover:text-indigo-500" title="Link"><LinkIcon size={12} /></button>
                      <button onClick={e => { e.stopPropagation(); deleteNode(node.id); }} className="p-1 hover:text-rose-500 opacity-0 group-hover:opacity-100" title="Remove"><Trash2 size={12} /></button>
                    </div>
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-tight leading-tight break-words">{node.label}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 px-6 py-2 bg-slate-950/90 backdrop-blur-md rounded-full border border-slate-800 text-[9px] font-black uppercase tracking-widest text-white/70 pointer-events-none">
            Pan canvas · Zoom with wheel · Click link icon then two nodes to connect
          </div>
        </div>
        )}
      </div>
    </div>
  );
};

export default ForensicCanvas;
