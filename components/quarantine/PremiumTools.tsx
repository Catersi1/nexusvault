/** Quarantined: not mounted. Kept so it can be wired back without digging through history. */

import React, { useState } from 'react';
import { 
  Sparkles, ImageIcon, Video, RefreshCw, Download, 
  ExternalLink, Play, Clock, ShieldAlert
} from 'lucide-react';
import { DocumentData } from '../../types';
import { GeminiService } from '../../services/geminiService';

interface Props {
  doc: DocumentData | null;
}

const PremiumTools: React.FC<Props> = ({ doc }) => {
  const [visualPrompt, setVisualPrompt] = useState('');
  const [generatingVisual, setGeneratingVisual] = useState(false);
  const [visualResult, setVisualResult] = useState<string | null>(null);

  const [videoPrompt, setVideoPrompt] = useState('');
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoResult, setVideoResult] = useState<string | null>(null);

  const handleGenerateImage = async () => {
    if (!visualPrompt) return;
    setGeneratingVisual(true);
    setVisualResult(null);
    try {
      const result = await GeminiService.generateVisual(visualPrompt);
      setVisualResult(result);
    } catch (e) {
      console.error(e);
    } finally {
      setGeneratingVisual(false);
    }
  };

  const handleGenerateVideo = async () => {
    if (!videoPrompt) return;
    setGeneratingVideo(true);
    setVideoResult(null);
    try {
      const result = await GeminiService.generateVideoBriefing(videoPrompt);
      setVideoResult(result);
    } catch (e) {
      console.error(e);
    } finally {
      setGeneratingVideo(false);
    }
  };

  if (!doc) {
    return (
      <div className="h-full flex flex-col items-center justify-center opacity-40">
        <Sparkles size={64} className="mb-4" />
        <h2 className="text-2xl font-bold">Studio Locked</h2>
        <p>Select a document to unlock generative briefings and cinematic visualizations.</p>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-8 bg-slate-900/40">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-4xl font-bold mb-2">Media Studio</h2>
            <p className="text-slate-400">Generate high-fidelity briefings and visualizations based on document intel.</p>
          </div>
          <div className="bg-indigo-600/10 border border-indigo-500/20 px-4 py-2 rounded-xl flex items-center gap-2">
            <Sparkles size={16} className="text-indigo-400" />
            <span className="text-xs font-bold text-indigo-400 uppercase tracking-widest">Premium Tier Active</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8">
          
          {/* Image Generation */}
          <section className="space-y-6">
            <div className="bg-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-indigo-600/20 text-indigo-400 rounded-lg"><ImageIcon size={20} /></div>
                <h3 className="text-xl font-bold">Cinematic Visualizer</h3>
              </div>
              
              <div className="mb-6">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Vision Prompt</label>
                <textarea 
                  value={visualPrompt}
                  onChange={e => setVisualPrompt(e.target.value)}
                  className="w-full h-24 bg-slate-900 border border-slate-800 rounded-xl p-4 text-sm outline-none focus:ring-1 focus:ring-indigo-600 resize-none transition-all"
                  placeholder="Describe the cinematic visualization... (e.g. A futuristic map of data connections between actors)"
                />
              </div>

              <button 
                onClick={handleGenerateImage}
                disabled={generatingVisual}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {generatingVisual ? <RefreshCw className="animate-spin" size={18} /> : <Sparkles size={18} />}
                Generate 1K Visualization
              </button>
            </div>

            {visualResult && (
              <div className="group relative rounded-3xl overflow-hidden border border-slate-800 shadow-2xl animate-in fade-in zoom-in-95 duration-500">
                <img src={visualResult} alt="Generated Visual" className="w-full aspect-video object-cover" />
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                  <button className="p-3 bg-white text-slate-950 rounded-full hover:scale-110 transition-transform">
                    <Download size={24} />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Video Generation */}
          <section className="space-y-6">
            <div className="bg-slate-950 border border-slate-800 rounded-3xl p-6 shadow-2xl">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-indigo-600/20 text-indigo-400 rounded-lg"><Video size={20} /></div>
                <h3 className="text-xl font-bold">Veo Briefing Engine</h3>
              </div>
              
              <div className="mb-6">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Briefing Focus</label>
                <textarea 
                  value={videoPrompt}
                  onChange={e => setVideoPrompt(e.target.value)}
                  className="w-full h-24 bg-slate-900 border border-slate-800 rounded-xl p-4 text-sm outline-none focus:ring-1 focus:ring-indigo-600 resize-none transition-all"
                  placeholder="Describe the video briefing content... (e.g. A forensic overview of the financial trail discovered in the report)"
                />
              </div>

              <button 
                onClick={handleGenerateVideo}
                disabled={generatingVideo}
                className="w-full py-3 bg-white text-slate-950 hover:bg-indigo-50 rounded-xl font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {generatingVideo ? <RefreshCw className="animate-spin" size={18} /> : <Play size={18} />}
                Generate 720p Briefing
              </button>
            </div>

            {generatingVideo && (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center animate-pulse">
                <div className="flex justify-center mb-4 text-indigo-500">
                  <RefreshCw size={48} className="animate-spin" />
                </div>
                <h4 className="font-bold mb-1">Synthesizing Video Stream</h4>
                <p className="text-xs text-slate-500 uppercase tracking-widest">Estimated time: 30-60 Seconds</p>
              </div>
            )}

            {videoResult && (
              <div className="rounded-3xl overflow-hidden border border-slate-800 shadow-2xl bg-black">
                <video src={videoResult} controls className="w-full aspect-video" />
                <div className="p-4 flex items-center justify-between text-xs text-slate-500 uppercase font-bold tracking-widest">
                  <span className="flex items-center gap-1"><Clock size={12} /> 1080P Briefing</span>
                  <a href={videoResult} target="_blank" className="hover:text-white flex items-center gap-1">
                    <ExternalLink size={12} /> External Playback
                  </a>
                </div>
              </div>
            )}

            {!videoResult && !generatingVideo && (
              <div className="p-8 border-2 border-dashed border-slate-800 rounded-3xl text-center opacity-30">
                <Video size={48} className="mx-auto mb-4" />
                <p className="text-sm">Video briefing will appear here.</p>
              </div>
            )}
          </section>

        </div>

        <div className="mt-12 p-6 bg-amber-500/10 border border-amber-500/20 rounded-3xl flex items-start gap-4">
          <ShieldAlert className="text-amber-500 mt-1" />
          <div>
            <h4 className="font-bold text-amber-500">Resource Consumption Notice</h4>
            <p className="text-sm text-slate-400 mt-1">
              Gemini 3 Pro Image and Veo Video generation models consume higher token tiers. Ensure your billing is active on Google Cloud Console to prevent generation stalls.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PremiumTools;
