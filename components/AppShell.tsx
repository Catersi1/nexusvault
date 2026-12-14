import React, { useCallback, useRef, useState } from 'react';
import {
  Activity, BookOpen, Brain, Crown, Database, FileText, Globe, History,
  Landmark, Loader2, Menu, Moon, Network, RefreshCw, Search, Settings, ShieldAlert,
  ShoppingBag, Sun, Users, X, Zap,
} from 'lucide-react';
import { ProjectTab, type DocumentData } from '../types';
import { buildGraph } from '../services/GraphService';
import { retrieve } from '../services/RagService';
import { VaultService } from '../services/vaultService';
import { resetApiCallsSession } from '../utils/llmCacheUtils';
import type { DocumentPipeline } from '../hooks/useDocumentPipeline';
import type { VaultSession } from '../hooks/useVaultSession';
import LibraryView from './LibraryView';
import CaseLogicView from './CaseLogicView';
import AnalyticsView from './AnalyticsView';
import AnalysisDashboard from './AnalysisDashboard';
import TimelineView from './TimelineView';
import ForensicCanvas from './ForensicCanvas';
import LocationsView from './LocationsView';
import ReaderView from './ReaderView';
import SettingsView from './SettingsView';
import PublicMarketplace from './PublicMarketplace';
import IntelligenceWiki from './IntelligenceWiki';
import WebResearchView from './WebResearchView';
import KgLibraryView from './KgLibraryView';

export function BootError({ message }: { message: string }) {
  return (
    <div className="fixed inset-0 bg-slate-950 flex flex-col items-center justify-center p-12 z-[9999] text-center">
       <ShieldAlert size={64} className="text-rose-500 mb-8" />
       <h1 className="text-2xl font-black text-white uppercase tracking-widest mb-4">Registry Lock Active</h1>
       <p className="text-slate-400 max-w-md text-sm leading-relaxed mb-8">{message}</p>
       <button onClick={() => window.location.reload()} className="px-8 py-3 bg-indigo-600 text-white rounded-xl font-black uppercase tracking-widest text-xs">Re-Attempt Handshake</button>
    </div>
  );
}

export function BootScreen() {
  return (
    <div className="fixed inset-0 bg-slate-950 flex flex-col items-center justify-center p-6 z-[9999]">
       <div className="max-w-md w-full text-center space-y-12">
          <div className="relative">
             <Brain size={48} className="text-indigo-500 mx-auto animate-pulse" />
             <div className="absolute inset-0 bg-indigo-500/20 blur-2xl animate-pulse"></div>
          </div>
          <h1 className="text-xl font-black text-white uppercase tracking-[0.3em]">Restoring Neural Link</h1>
       </div>
    </div>
  );
}

function getTabIcon(tab: ProjectTab) {
  switch(tab) {
    case ProjectTab.LIBRARY: return <Database size={20} />;
    case ProjectTab.KNOWLEDGE_GRAPH: return <Network size={20} />;
    case ProjectTab.ANALYSIS: return <Zap size={20} />;
    case ProjectTab.READER: return <BookOpen size={20} />;
    case ProjectTab.WEB_RESEARCH: return <Search size={20} />;
    case ProjectTab.CASE_LOGIC: return <Landmark size={20} />;
    case ProjectTab.WIKIS: return <Users size={20} />;
    case ProjectTab.PUBLIC_MARKET: return <ShoppingBag size={20} />;
    case ProjectTab.ANALYTICS: return <Activity size={20} />;
    case ProjectTab.LOCATIONS: return <Globe size={20} />;
    case ProjectTab.TIMELINE: return <History size={20} />;
    case ProjectTab.CANVAS: return <Brain size={20} />;
    case ProjectTab.SETTINGS: return <Settings size={20} />;
    default: return <Settings size={20} />;
  }
}

interface Props {
  session: VaultSession;
  pipeline: DocumentPipeline;
}

const AppShell: React.FC<Props> = ({ session, pipeline }) => {
  const {
    activeTab, setActiveTab, documents, selectedDoc, setSelectedDoc, hasApiKey,
    uploading, isSaving, setIsSaving, isDarkMode, setIsDarkMode,
    canvasNodes, setCanvasNodes, canvasLinks, setCanvasLinks, graphSerialized, setGraphSerialized,
    autoGraphEnabled, setAutoGraphEnabled, ragEnabled, setRagEnabled, maxRagChunks, setMaxRagChunks,
    autoTranslateTagalog, setAutoTranslateTagalog, showTranslationProgress, setShowTranslationProgress,
    maxTranslationChunkSize, setMaxTranslationChunkSize, minimizeApiCalls, setMinimizeApiCalls,
    deepAiScanEnabled, setDeepAiScan, autoNeo4jSync, setAutoNeo4jSync, apiCallsSession, setApiCallsSession,
    caseLogic, setCaseLogic, bounties, setBounties, wikis, setWikis, ragChunks, setRagChunks,
    otherTabDetected, setOtherTabDetected, systemIssues, setSystemIssues,
    documentsRef, graphSerializedRef, wikisRef, isHydratedRef,
    importKgLibraryToCanvas, pushVaultToNeo4j, checkKeyStatus, bootSystem,
    handleUpdateDoc, handleClearVault,
  } = session;

  const {
    statusMessage, mappingProgress, nlpRunningDocId, runAiRunningDocId, runAiProgress,
    runOcr, handleBatchProcess, handleReEmbedVault, handleDeepScan,
    handleFullPipeline, handleUpload, handleOcrReupload,
    triggerFileInput, triggerFolderInput, triggerImportInput,
    fileInputRef, folderInputRef, importInputRef, ocrReuploadInputRef,
  } = pipeline;

  const libraryScrollTopRef = useRef(0);
  const noopLibrary = useCallback(() => {}, []);
  const [sectionsOpen, setSectionsOpen] = useState(false);

  const handleLibraryOpenDoc = useCallback((doc: DocumentData) => {
    const latest = documentsRef.current.find(d => d.id === doc.id) ?? doc;
    setSelectedDoc(latest);
    setActiveTab(ProjectTab.READER);
  }, [documentsRef, setSelectedDoc, setActiveTab]);

  const openDocumentById = useCallback((docId: string) => {
    const latest = documentsRef.current.find((doc) => doc.id === docId);
    if (!latest) return;
    setSelectedDoc(latest);
    setActiveTab(ProjectTab.READER);
  }, [documentsRef, setSelectedDoc, setActiveTab]);

  const handleLibraryExportVault = useCallback(() => {
    VaultService.exportVault().then(data => {
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nexus-export.json`;
      link.click();
    });
  }, []);

  return (
    <div className={`flex flex-row h-[100dvh] min-h-0 w-full overflow-hidden ${isDarkMode ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'}`}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-[10000] focus:px-4 focus:py-2 focus:bg-indigo-600 focus:text-white focus:rounded-lg"
      >
        Skip to content
      </a>

      {uploading && (
        <div role="status" aria-live="polite" className="fixed inset-0 z-[9999] bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-6">
           <div className="flex flex-col items-center gap-6 w-full max-w-md">
              <Loader2 size={48} className="animate-spin text-indigo-500 flex-shrink-0" />
              <p className="text-sm font-black uppercase text-white tracking-widest text-center">{statusMessage}</p>
              <div className="w-full space-y-2">
                 <div className="h-3 w-full rounded-full bg-slate-700 overflow-hidden">
                    <div
                       className="h-full bg-indigo-500 transition-all duration-300 ease-out rounded-full"
                       style={{ width: `${Math.min(100, Math.max(0, mappingProgress))}%` }}
                    />
                 </div>
                 <p className="text-[10px] font-black uppercase text-indigo-300 tracking-widest text-center">{mappingProgress}%</p>
              </div>
           </div>
        </div>
      )}

      {statusMessage && !uploading && (
        <div role="status" className={`fixed top-4 left-1/2 -translate-x-1/2 z-[9998] px-6 py-3 rounded-xl text-white text-sm font-black uppercase tracking-widest shadow-xl border ${statusMessage.toLowerCase().includes('failed') ? 'bg-rose-600 border-rose-400/30' : 'bg-emerald-600 border-emerald-400/30'}`}>
          {statusMessage}
        </div>
      )}

      {otherTabDetected && sessionStorage.getItem('nexus_dismiss_other_tab') !== 'true' && (
        <div className={`fixed top-0 left-0 right-0 z-[9997] px-4 py-2 flex items-center justify-between gap-4 ${isDarkMode ? 'bg-amber-900/90 text-amber-100 border-b border-amber-600/50' : 'bg-amber-100 text-amber-900 border-b border-amber-400'}`}>
          <span className="text-xs font-bold">
            Another tab is running DocuMind Nexus at this address. Using one tab avoids connection issues (e.g. LM Studio) and keeps data in sync.
          </span>
          <button
            type="button"
            onClick={() => { sessionStorage.setItem('nexus_dismiss_other_tab', 'true'); setOtherTabDetected(false); }}
            className="flex-shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-black uppercase"
          >
            Use this tab anyway
          </button>
        </div>
      )}

      <input type="file" ref={fileInputRef} onChange={handleUpload} multiple accept=".pdf" className="hidden" />
      <input
        type="file"
        ref={folderInputRef}
        onChange={handleUpload}
        multiple
        {...({ webkitdirectory: "", directory: "" } as any)}
        className="hidden"
      />
      <input type="file" ref={importInputRef} onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsSaving(true);
        const text = await file.text();
        await VaultService.importVault(text);
        window.location.reload();
      }} accept=".json" className="hidden" />
      <input
        type="file"
        ref={ocrReuploadInputRef}
        accept=".pdf"
        className="hidden"
        onChange={handleOcrReupload}
      />

      <nav aria-label="Sections" className={`${sectionsOpen ? 'fixed inset-0 z-[200] flex' : 'hidden'} md:static md:z-auto md:flex flex-shrink-0 w-full md:w-64 h-[100dvh] flex-col border-r py-6 transition-colors ${isDarkMode ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
        <div className="flex items-start justify-between gap-3 mb-8 px-5">
           <div className="flex flex-col items-start gap-3">
           <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-600 rounded-xl shadow-lg text-white"><Brain size={22} /></div>
              <h1 className="text-lg font-black tracking-tight text-indigo-600">NEXUS<span className={isDarkMode ? 'text-white' : 'text-slate-900'}>VAULT</span></h1>
           </div>
           <div className="flex items-center gap-2 mt-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-full">
              <Crown size={12} className="text-amber-500" />
              <span className="text-[10px] font-black uppercase text-amber-500 tracking-widest">Premium Tier</span>
           </div>
           </div>
           <button type="button" className="md:hidden p-2 rounded-lg border border-slate-700" aria-label="Close sections" onClick={() => setSectionsOpen(false)}>
             <X size={18} />
           </button>
        </div>

        <div className="flex-1 flex flex-col items-stretch overflow-y-auto scrollbar-hide px-3 space-y-1">
           {Object.values(ProjectTab).map((tab) => (
             <button
               key={tab}
               type="button"
               aria-current={activeTab === tab ? 'page' : undefined}
               onClick={() => { setActiveTab(tab); setSectionsOpen(false); }}
               className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-left transition-all focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                 activeTab === tab
                   ? 'bg-indigo-600 text-white shadow-md'
                   : isDarkMode
                     ? 'text-slate-500 hover:bg-slate-800 hover:text-slate-200'
                     : 'text-slate-600 hover:bg-indigo-50 hover:text-slate-900'
               }`}
             >
               {getTabIcon(tab)}
               <span className="text-xs font-semibold uppercase tracking-wide">{tab.replace(/_/g, ' ')}</span>
             </button>
           ))}
        </div>

        <div className="mt-auto px-4 pt-4 border-t dark:border-slate-800">
           <button type="button" onClick={() => setIsDarkMode(!isDarkMode)} className={`w-full flex items-center justify-center gap-2 p-3 rounded-xl border transition-all focus-visible:ring-2 focus-visible:ring-indigo-400 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 shadow-sm'}`}>
             {isDarkMode ? <Sun size={18} /> : <Moon size={18} />}
             <span className="text-xs font-semibold">{isDarkMode ? 'Light mode' : 'Dark mode'}</span>
           </button>
        </div>
      </nav>

      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col min-w-0 h-[100dvh] overflow-hidden outline-none">
        <header className="h-14 border-b flex items-center justify-between px-3 md:px-6 flex-shrink-0 dark:border-slate-800 z-50 gap-2">
           <div className="flex items-center gap-2 md:gap-4 min-w-0">
              <button type="button" className="md:hidden p-2 rounded-lg border dark:border-slate-800" aria-label="Open sections" aria-expanded={sectionsOpen} onClick={() => setSectionsOpen(true)}>
                <Menu size={18} />
              </button>
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400 truncate">{activeTab.replace(/_/g, ' ')}</span>
              {selectedDoc && (
                <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-indigo-500/10 rounded-lg text-indigo-500 min-w-0 border border-indigo-500/20">
                  <FileText size={14} className="flex-shrink-0" />
                  <span className="text-sm font-semibold truncate max-w-[40vw] md:max-w-[320px]">{selectedDoc.title}</span>
                </div>
              )}
           </div>
           <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-emerald-500/10 text-emerald-500 rounded-lg text-xs font-semibold uppercase border border-emerald-500/20">
                <RefreshCw size={12} className={isSaving ? "animate-spin" : ""} /> {isHydratedRef.current ? 'Registry OK' : 'Hydrating...'}
              </div>
              <button type="button" aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setIsDarkMode(!isDarkMode)} className="p-2 rounded-lg border dark:border-slate-800 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-indigo-400">
                {isDarkMode ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-slate-400" />}
              </button>
           </div>
        </header>

        <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden">
          {activeTab === ProjectTab.KNOWLEDGE_GRAPH && (
            <KgLibraryView
              isDarkMode={isDarkMode}
              onImportToCanvas={importKgLibraryToCanvas}
              onOpenSettings={() => setActiveTab(ProjectTab.SETTINGS)}
              documents={documents}
              wikis={wikis}
              ragChunks={ragChunks}
              caseLogic={caseLogic}
              graphSerialized={graphSerialized}
              onGraphChange={setGraphSerialized}
            />
          )}
          {activeTab === ProjectTab.LIBRARY && (
            <LibraryView
              documents={documents}
              onSelect={handleLibraryOpenDoc}
              onRead={handleLibraryOpenDoc}
              onUpload={triggerFileInput}
              onFolderUpload={triggerFolderInput}
              onRestore={noopLibrary}
              onExport={handleLibraryExportVault}
              onImport={triggerImportInput}
              onUpdateDoc={handleUpdateDoc}
              onFullPipeline={handleFullPipeline}
              onBatchProcess={handleBatchProcess}
              uploading={uploading}
              nlpRunningDocId={nlpRunningDocId}
              runAiRunningDocId={runAiRunningDocId}
              runAiProgress={runAiProgress}
              isDarkMode={isDarkMode}
              vaultDetected={documents.length > 0}
              suppressedCount={0}
              libraryScrollTopRef={libraryScrollTopRef}
            />
          )}
          {activeTab === ProjectTab.READER && (
            <ReaderView
              doc={selectedDoc ? (documents.find(d => d.id === selectedDoc.id) ?? selectedDoc) : null}
              onBack={() => setActiveTab(ProjectTab.LIBRARY)}
              onUpdateDoc={handleUpdateDoc}
              onRunOcr={runOcr}
              onDeepScan={handleDeepScan}
              onFullPipeline={handleFullPipeline}
              nlpRunningDocId={nlpRunningDocId}
              runAiRunningDocId={runAiRunningDocId}
              runAiProgress={runAiProgress}
              isDarkMode={isDarkMode}
              setWikis={setWikis}
              wikis={wikis}
              maxTranslationChunkSize={maxTranslationChunkSize}
            />
          )}
          {activeTab === ProjectTab.ANALYSIS && (
            <AnalysisDashboard
              doc={selectedDoc}
              allDocs={documents}
              onSelectDoc={setSelectedDoc}
              onUpdateDoc={handleUpdateDoc}
              onInitialize={runOcr}
              onDeepScan={handleDeepScan}
              isDarkMode={isDarkMode}
              ragChunks={ragChunks}
            />
          )}
          {activeTab === ProjectTab.WEB_RESEARCH && <WebResearchView isDarkMode={isDarkMode} />}
          {activeTab === ProjectTab.CASE_LOGIC && <CaseLogicView logic={caseLogic} setLogic={setCaseLogic} documents={documents} graphSerialized={graphSerialized} canvasNodes={canvasNodes} canvasLinks={canvasLinks} ragChunks={ragChunks} setRagChunks={setRagChunks} isDarkMode={isDarkMode} ragEnabled={ragEnabled} maxRagChunks={maxRagChunks} minimizeApiCalls={minimizeApiCalls} />}
          {activeTab === ProjectTab.PUBLIC_MARKET && <PublicMarketplace bounties={bounties} setBounties={setBounties} isDarkMode={isDarkMode} documents={documents} />}
          {activeTab === ProjectTab.WIKIS && <IntelligenceWiki wikis={wikis} setWikis={setWikis} documents={documents} isDarkMode={isDarkMode} ragEnabled={ragEnabled} maxRagChunks={maxRagChunks} minimizeApiCalls={minimizeApiCalls} graphSerialized={graphSerialized} onGraphChange={setGraphSerialized} onOpenDocument={openDocumentById} />}
          {activeTab === ProjectTab.ANALYTICS && <AnalyticsView documents={documents} wikis={wikis} isDarkMode={isDarkMode} onUpdateDoc={handleUpdateDoc} graphSerialized={graphSerialized} onGraphChange={setGraphSerialized} onOpenDocument={openDocumentById} />}
          {activeTab === ProjectTab.LOCATIONS && <LocationsView documents={documents} isDarkMode={isDarkMode} />}
          {activeTab === ProjectTab.TIMELINE && <TimelineView documents={documents} onUpdateDoc={handleUpdateDoc} isDarkMode={isDarkMode} />}
          {activeTab === ProjectTab.CANVAS && <ForensicCanvas documents={documents} nodes={canvasNodes} setNodes={setCanvasNodes} links={canvasLinks} setLinks={setCanvasLinks} isDarkMode={isDarkMode} graphSerialized={graphSerialized} onGraphChange={setGraphSerialized} wikis={wikis} onBuildGraph={() => { const next = buildGraph(documentsRef.current, wikisRef.current, graphSerializedRef.current); setGraphSerialized(next); }} autoGraphEnabled={autoGraphEnabled} />}
          {activeTab === ProjectTab.SETTINGS && <SettingsView onExport={handleLibraryExportVault} onImport={() => importInputRef.current?.click()} onClearVault={handleClearVault} onSelectKey={() => window.aistudio?.openSelectKey().then(checkKeyStatus)} hasApiKey={hasApiKey} isDarkMode={isDarkMode} toggleDarkMode={() => setIsDarkMode(!isDarkMode)} onForceMirrorSync={bootSystem} systemIssues={systemIssues} onClearSystemIssues={() => setSystemIssues([])} autoGraphEnabled={autoGraphEnabled} setAutoGraphEnabled={setAutoGraphEnabled} ragEnabled={ragEnabled} setRagEnabled={setRagEnabled} maxRagChunks={maxRagChunks} setMaxRagChunks={setMaxRagChunks} onReEmbedVault={handleReEmbedVault} onRagDebugQuery={async (q) => retrieve(q, maxRagChunks)} autoTranslateTagalog={autoTranslateTagalog} setAutoTranslateTagalog={setAutoTranslateTagalog} showTranslationProgress={showTranslationProgress} setShowTranslationProgress={setShowTranslationProgress} maxTranslationChunkSize={maxTranslationChunkSize} setMaxTranslationChunkSize={setMaxTranslationChunkSize} minimizeApiCalls={minimizeApiCalls} setMinimizeApiCalls={setMinimizeApiCalls} deepAiScanEnabled={deepAiScanEnabled} setDeepAiScanEnabled={setDeepAiScan} apiCallsSession={apiCallsSession} onResetApiCallsSession={() => { resetApiCallsSession(); setApiCallsSession(0); }} onPushVaultToNeo4j={pushVaultToNeo4j} autoNeo4jSync={autoNeo4jSync} setAutoNeo4jSync={setAutoNeo4jSync} />}
        </div>
      </main>
    </div>
  );
};

export default AppShell;
