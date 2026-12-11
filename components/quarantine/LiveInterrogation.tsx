/** Quarantined: not mounted. Kept so it can be wired back without digging through history. */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Mic, MicOff, ShieldCheck, Activity, Terminal, Info } from 'lucide-react';
import { DocumentData } from '../../types';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';

interface Props {
  doc: DocumentData | null;
}

const LiveInterrogation: React.FC<Props> = ({ doc }) => {
  const [isActive, setIsActive] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'active'>('idle');
  const [transcriptions, setTranscriptions] = useState<string[]>([]);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<any>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // Fix: Implemented manual Base64 decoding to handle model raw audio output
  const decodeBase64 = (base64: string) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  // Fix: Implemented manual PCM audio decoding for real-time playback
  const decodeAudio = async (data: Uint8Array, ctx: AudioContext) => {
    const dataInt16 = new Int16Array(data.buffer);
    const buffer = ctx.createBuffer(1, dataInt16.length, 24000);
    const channelData = buffer.getChannelData(0);
    for (let i = 0; i < dataInt16.length; i++) {
      channelData[i] = dataInt16[i] / 32768.0;
    }
    return buffer;
  };

  // Fix: Implemented manual PCM audio encoding for microphone streaming
  const encodePCM = (data: Float32Array) => {
    const int16 = new Int16Array(data.length);
    for (let i = 0; i < data.length; i++) int16[i] = data[i] * 32768;
    let binary = '';
    const bytes = new Uint8Array(int16.buffer);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  };

  const startSession = async () => {
    if (!doc) return;
    setStatus('connecting');
    
    try {
      // Fix: Initializing GoogleGenAI instance right before call for fresh key access
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      audioContextRef.current = outputCtx;
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
          systemInstruction: `You are the Nexus Intelligence Interrogator. You are discussing the document titled: "${doc.title}". 
          Full document content: ${doc.textContent.substring(0, 10000)}. 
          Answer questions forensically and precisely based on the document's content.`
        },
        callbacks: {
          onopen: () => {
            setStatus('active');
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processor.onaudioprocess = (e) => {
              const pcmBase64 = encodePCM(e.inputBuffer.getChannelData(0));
              // Fix: Solely rely on sessionPromise resolves to send inputs to avoid race conditions
              sessionPromise.then(s => s.sendRealtimeInput({ media: { data: pcmBase64, mimeType: 'audio/pcm;rate=16000' } }));
            };
            source.connect(processor);
            processor.connect(inputCtx.destination);
          },
          onmessage: async (msg: LiveServerMessage) => {
            const audioData = msg.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (audioData) {
              const buffer = await decodeAudio(decodeBase64(audioData), outputCtx);
              const source = outputCtx.createBufferSource();
              source.buffer = buffer;
              source.connect(outputCtx.destination);
              // Fix: Using nextStartTime to track end of audio queue for gapless playback
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputCtx.currentTime);
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += buffer.duration;
              sourcesRef.current.add(source);
              source.onended = () => sourcesRef.current.delete(source);
            }
            if (msg.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => s.stop());
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
            }
          },
          // Fix: Added mandatory onerror and onclose callbacks
          onerror: (e: ErrorEvent) => {
            console.error('Nexus Neural Link Error:', e);
            setStatus('idle');
            setIsActive(false);
          },
          onclose: (e: CloseEvent) => {
            console.debug('Nexus Neural Link Closed:', e);
            setStatus('idle');
            setIsActive(false);
          }
        }
      });
      sessionRef.current = await sessionPromise;
      setIsActive(true);
    } catch (e) {
      console.error(e);
      setStatus('idle');
    }
  };

  const stopSession = () => {
    sessionRef.current?.close();
    streamRef.current?.getTracks().forEach(t => t.stop());
    setIsActive(false);
    setStatus('idle');
  };

  if (!doc) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-12 text-slate-500">
        <ShieldCheck size={48} className="mb-4 opacity-20" />
        <p className="text-lg">Subject identification required for interrogation.</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col p-8 bg-slate-950/20">
      <div className="max-w-4xl mx-auto w-full flex-1 flex flex-col gap-8">
        
        <header className="flex justify-between items-end">
          <div>
            <h2 className="text-3xl font-bold mb-2">Voice Interrogation</h2>
            <p className="text-slate-400">Speak naturally to query forensic intel from <span className="text-indigo-400">{doc.title}</span>.</p>
          </div>
          <div className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-widest border ${
            status === 'active' ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' : 
            status === 'connecting' ? 'bg-amber-500/10 text-amber-500 border-amber-500/30 animate-pulse' :
            'bg-slate-800 text-slate-500 border-slate-700'
          }`}>
            {status === 'active' ? 'Neural Link Active' : status === 'connecting' ? 'Handshaking...' : 'Offline'}
          </div>
        </header>

        <div className="flex-1 bg-slate-900/40 border border-slate-800/50 rounded-3xl p-8 flex flex-col items-center justify-center relative overflow-hidden group">
          <div className="absolute inset-0 opacity-10 group-hover:opacity-20 transition-opacity bg-[radial-gradient(#6366f1_1px,transparent_1px)] [background-size:32px_32px]"></div>
          
          <div className={`w-48 h-48 rounded-full flex items-center justify-center transition-all duration-700 relative ${
            status === 'active' ? 'bg-indigo-600/10 scale-110' : 'bg-slate-950'
          }`}>
            {status === 'active' && (
              <div className="absolute inset-0 rounded-full border border-indigo-500/50 animate-ping opacity-20"></div>
            )}
            <button 
              onClick={isActive ? stopSession : startSession}
              disabled={status === 'connecting'}
              className={`w-32 h-32 rounded-full flex items-center justify-center transition-all shadow-2xl z-10 ${
                isActive ? 'bg-rose-600 hover:bg-rose-500' : 'bg-indigo-600 hover:bg-indigo-500'
              }`}
            >
              {isActive ? <MicOff size={48} className="text-white" /> : <Mic size={48} className="text-white" />}
            </button>
          </div>

          <div className="mt-12 text-center">
            <h3 className="text-xl font-bold text-white mb-2">
              {status === 'active' ? 'Listening to voice pattern...' : 'Begin Voice Interrogation'}
            </h3>
            <p className="text-slate-400 text-sm max-w-sm">
              {status === 'active' 
                ? 'Ask about key entities, timelines, or potential inconsistencies in the file.' 
                : 'Initializes a multi-modal low-latency neural link with the intelligence engine.'}
            </p>
          </div>

          {status === 'active' && (
            <div className="mt-8 flex gap-2">
              {[1,2,3,4,5].map(i => (
                <div key={i} className="w-1 h-8 bg-indigo-500/50 rounded-full animate-pulse" style={{ animationDelay: `${i * 0.1}s` }}></div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-slate-900/40 p-4 border border-slate-800/50 rounded-2xl flex items-center gap-3">
            <Terminal size={18} className="text-indigo-400" />
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Link Rate: 24kHz Out / 16kHz In</div>
          </div>
          <div className="bg-slate-900/40 p-4 border border-slate-800/50 rounded-2xl flex items-center gap-3">
            <Info size={18} className="text-indigo-400" />
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">Security: Encrypted P2P</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LiveInterrogation;
