
// GeminiService.ts: Core intelligence orchestration layer for the Nexus Vault.
import { GoogleGenAI, Type, GenerateContentResponse, Modality } from "@google/genai";
import { DocumentData, CaseLogic, CanvasNode, CanvasLink, ForensicWiki } from "../types";

export class GeminiService {
  private static getAiClient() {
    // Fresh client instance created per request to ensure latest environment variables/API keys are used.
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  static async extractTextFromPDF(file: File, onProgress?: (percent: number) => void): Promise<{ text: string, previews: string[] }> {
    if (!window.pdfjsLib) throw new Error("PDF Engine not initialized");
    
    if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }

    const arrayBuffer = await file.arrayBuffer();
    try {
      const loadingTask = window.pdfjsLib.getDocument({ 
        data: arrayBuffer, 
        useSystemFonts: true,
        stopAtErrors: false 
      });
      const pdf = await loadingTask.promise;
      let fullText = '';
      const previews: string[] = [];
      
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        if (onProgress) onProgress(Math.round((i / pdf.numPages) * 100));

        if (i <= 100) { // Limit text to first 100 pages for performance
          const textContent = await page.getTextContent();
          const pageText = textContent.items.map((item: any) => item.str).join(' ');
          fullText += `[PAGE ${i}]\n${pageText}\n\n`;
        }
        
        if (i <= 15) { // Limit previews to save memory
          const viewport = page.getViewport({ scale: 0.8 });
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (context) {
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            await page.render({ canvasContext: context, viewport: viewport }).promise;
            previews.push(canvas.toDataURL('image/jpeg', 0.5));
          }
        }
        page.cleanup();
      }
      return { text: fullText.trim(), previews };
    } catch (err) {
      throw new Error("PDF mapping failure.");
    }
  }

  /** Extract people and organizations from text (used by OCR and NLP). */
  static extractPeopleAndOrgs(text: string): { name: string; type: 'Person' | 'Org' }[] {
    if (!text || text.length < 20) return [];
    const entitySet = new Map<string, 'Person' | 'Org'>();
    const capRun = /(?:^|[.\s])([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,4})(?=[.\s,]|$)/g;
    const orgSuffix = /\b(Inc\.?|Corp\.?|Ltd\.?|LLC|L\.?L\.?C\.?|Co\.?|Company|Group|Association|Foundation|Institute|Council|Committee|Department|Agency|Corporation)\s*$/i;
    let m;
    while ((m = capRun.exec(text)) !== null) {
      const raw = m[1].trim();
      if (raw.length < 3 || raw.length > 60) continue;
      const name = raw.replace(/\s+/g, ' ').trim();
      const type: 'Person' | 'Org' = orgSuffix.test(name) || name.split(/\s+/).length === 1 ? 'Org' : 'Person';
      entitySet.set(name, type);
    }
    return Array.from(entitySet.entries()).slice(0, 80).map(([name, type]) => ({ name, type }));
  }

  static performLocalHeuristicAnalysis(text: string) {
    if (!text || text.length < 30) return {
      entities: [] as { name: string; type: string }[], locations: [], timeline: [], hotWords: [], 
      aiContext: "Pending deep scan.", docCategory: "Unclassified"
    };
    const words = text.split(/\s+/).filter(w => w.length > 5);
    const hotWordsMap: Record<string, number> = {};
    words.forEach(w => {
      const clean = w.replace(/[^a-zA-Z]/g, '').toLowerCase();
      if (clean.length > 5) hotWordsMap[clean] = (hotWordsMap[clean] || 0) + 1;
    });
    const sortedHotWords = Object.entries(hotWordsMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([word, count]) => ({ word, count }));
    const entities = this.extractPeopleAndOrgs(text);
    return {
      entities: entities.map(e => ({ name: e.name, type: e.type })),
      locations: [], timeline: [],
      hotWords: sortedHotWords,
      aiContext: "Local signal indexing complete.",
      docCategory: "Pending Deep Scan"
    };
  }

  /** Local NLP (no API): entities, dates/timeline, hot words. Same shape as analyzeDocument for drop-in use. Never throws. */
  static performLocalNer(filename: string, text: string | undefined | null): {
    suggested_title: string;
    doc_type: string;
    ai_context: string;
    full_ocr_text: string;
    entities: { name: string; type: string }[];
    locations: { name: string; lat: number; lng: number }[];
    timeline: { id?: string; date: string; event: string }[];
    hotWords: { word: string; count: number }[];
  } {
    const safeText = typeof text === 'string' ? text : '';
    if (!safeText || safeText.length < 10) {
      return {
        suggested_title: filename || 'Document',
        doc_type: "Unclassified",
        ai_context: "Local NLP: insufficient text.",
        full_ocr_text: safeText,
        entities: [],
        locations: [],
        timeline: [],
        hotWords: []
      };
    }
    let hotWords: { word: string; count: number }[] = [];
    try {
      hotWords = (this.performLocalHeuristicAnalysis(safeText).hotWords || []) as { word: string; count: number }[];
    } catch {
      hotWords = [];
    }

    let entities: { name: string; type: string }[] = [];
    try {
      entities = this.extractPeopleAndOrgs(safeText).slice(0, 50).map(e => ({
        name: e.name,
        type: e.type as string
      }));
    } catch {
      entities = [];
    }

    const timeline: { id: string; date: string; event: string }[] = [];
    const datePatterns = [
      { re: /\b(\d{4}-\d{2}-\d{2})\b[:\s,]*([^.\n]{5,200})/g, norm: (d: string) => d },
      { re: /\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b[:\s,]*([^.\n]{5,200})/g, norm: (d: string) => d },
      { re: /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b[:\s,]*([^.\n]{5,200})/gi, norm: (d: string) => d.trim() },
      { re: /\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})\b[:\s,]*([^.\n]{5,200})/gi, norm: (d: string) => d.trim() },
      { re: /\b(\d{4})\b[:\s,]+([^.\n]{8,200})/g, norm: (d: string) => `${d}-01-01` }
    ];
    const seen = new Set<string>();
    let m: RegExpExecArray | null;
    for (const { re, norm } of datePatterns) {
      re.lastIndex = 0;
      try {
        while ((m = re.exec(safeText)) !== null) {
          const date = norm(m[1].trim());
          const event = m[2].trim().replace(/\s+/g, " ").slice(0, 200);
          const key = `${date}|${event.slice(0, 40)}`;
          if (!seen.has(key) && event.length >= 5) {
            seen.add(key);
            timeline.push({ id: `local-${Date.now()}-${timeline.length}`, date, event });
          }
        }
      } catch {
        // skip this pattern on error
      }
    }

    const locations = this.extractLocationNames(safeText).map(name => ({ name, lat: 0, lng: 0 }));

    const summary = safeText.slice(0, 500).replace(/\s+/g, " ").trim();
    return {
      suggested_title: filename || 'Document',
      doc_type: "Forensic Unit",
      ai_context: `Local NLP extraction (no AI): entities ${entities.length}, locations ${locations.length}, dates ${timeline.length}, keywords ${hotWords.length}. Preview: ${summary}…`,
      full_ocr_text: safeText,
      entities,
      locations,
      timeline,
      hotWords
    };
  }

  /** Extract candidate place/location names from text (no API). */
  static extractLocationNames(text: string): string[] {
    if (!text || text.length < 20) return [];
    const seen = new Set<string>();
    const add = (raw: string) => {
      const name = raw.replace(/\s+/g, ' ').trim().slice(0, 80);
      if (name.length >= 2 && name.length <= 80 && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        return name;
      }
      return null;
    };
    const out: string[] = [];
    const patterns = [
      /\b(?:in|at|from)\s+([A-Z][A-Za-z\s\-']{2,50}?)(?=\s*[.,;)\]\n]|$)/g,
      /\b([A-Z][A-Za-z\s\-']+),\s*(?:[A-Z][A-Za-z\s\-']+|(?:USA|UK|US|U\.S\.|U\.K\.))(?=\s*[.,;)\]\n]|$)/g,
      /\b(?:City|State|County|Province|Republic)\s+of\s+([A-Z][A-Za-z\s\-']{2,50}?)(?=\s*[.,;)\]\n]|$)/gi,
      /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+(?:Street|St|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr|Lane|Ln|Place|Pl)\b/g,
    ];
    for (const re of patterns) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      try {
        while ((m = re.exec(text)) !== null) {
          const name = add(m[1].trim());
          if (name) out.push(name);
        }
      } catch {
        // skip
      }
    }
    return out.slice(0, 30);
  }

  /** Geocode place names via OpenStreetMap Nominatim (free, no key). Respects 1 req/sec; returns locations with lat/lng or 0,0. */
  static async geocodeLocations(names: string[]): Promise<{ name: string; lat: number; lng: number }[]> {
    const results: { name: string; lat: number; lng: number }[] = [];
    const unique = Array.from(new Set(names.map(n => n.trim()).filter(Boolean))).slice(0, 15);
    for (let i = 0; i < unique.length; i++) {
      const name = unique[i];
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(name)}&limit=1`;
        const res = await fetch(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'DocumindNexus/1.0' } });
        if (!res.ok) {
          results.push({ name, lat: 0, lng: 0 });
          continue;
        }
        const json = await res.json();
        if (Array.isArray(json) && json[0]?.lat != null && json[0]?.lon != null) {
          results.push({ name, lat: parseFloat(json[0].lat), lng: parseFloat(json[0].lon) });
        } else {
          results.push({ name, lat: 0, lng: 0 });
        }
      } catch {
        results.push({ name, lat: 0, lng: 0 });
      }
      if (i < unique.length - 1) await new Promise(r => setTimeout(r, 1100));
    }
    return results;
  }

  static async analyzeDocument(filename: string, text: string, previews: string[] = []): Promise<any> {
    const ai = this.getAiClient();
    const parts: any[] = [{ text: `TASK: Forensic Extraction for unit: "${filename}". Text: ${text.substring(0, 8000)}` }];
    previews.slice(0, 5).forEach(data => {
      parts.push({ inlineData: { mimeType: "image/jpeg", data: data.split(',')[1] } });
    });
    
    const response = await ai.models.generateContent({ 
      model: "gemini-3-pro-preview", 
      contents: { parts }, 
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggested_title: { type: Type.STRING },
            doc_type: { type: Type.STRING },
            ai_context: { type: Type.STRING },
            full_ocr_text: { type: Type.STRING },
            entities: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, type: { type: Type.STRING } } } },
            hotWords: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { word: { type: Type.STRING }, count: { type: Type.NUMBER } } } },
            locations: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, lat: { type: Type.NUMBER }, lng: { type: Type.NUMBER } } } },
            timeline: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { date: { type: Type.STRING }, event: { type: Type.STRING } } } }
          },
          required: ["full_ocr_text", "ai_context"]
        }
      } 
    });
    return JSON.parse(response.text || '{}');
  }

  /** Web search via Gemini Google Search grounding. Use searchWeb() for a call that falls back to Wikipedia when Gemini is unavailable. */
  static async searchWebIntel(query: string): Promise<{ text?: string; groundingChunks?: any[] }> {
    const apiKey = process.env.API_KEY;
    if (!apiKey?.trim()) throw new Error('API key not set');
    const ai = this.getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: query,
      config: { tools: [{ googleSearch: {} }] },
    });
    const candidates = (response as any).candidates;
    const groundingMetadata = Array.isArray(candidates) && candidates[0] ? (candidates[0] as any).groundingMetadata : undefined;
    const groundingChunks = groundingMetadata?.groundingChunks ?? undefined;
    return {
      text: (response as any).text,
      groundingChunks: Array.isArray(groundingChunks) ? groundingChunks : undefined,
    };
  }

  /** Unified web search: tries Gemini grounding first; on failure or no API key, uses Wikipedia OpenSearch (no key). */
  static async searchWeb(query: string): Promise<{ title: string; url: string; snippet: string; source: string }[]> {
    const q = query.trim();
    if (!q) return [];

    try {
      const out = await this.searchWebIntel(q);
      const chunks = out.groundingChunks;
      if (Array.isArray(chunks) && chunks.length > 0) {
        return chunks.map((chunk: any) => ({
          title: chunk.web?.title ?? 'Intelligence Signal',
          url: chunk.web?.uri ?? '#',
          snippet: chunk.web?.snippet ?? (out.text ? String(out.text).slice(0, 200) : 'Web result.'),
          source: 'Web Source',
        }));
      }
    } catch (_) {
      // Fall through to Wikipedia fallback
    }

    try {
      const enc = encodeURIComponent(q);
      const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${enc}&limit=10&format=json&origin=*`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!Array.isArray(json) || json.length < 4) return [];
      const titles = json[1] as string[];
      const descriptions = json[2] as string[];
      const urls = json[3] as string[];
      if (!Array.isArray(titles) || !Array.isArray(urls)) return [];
      return titles.map((title: string, i: number) => ({
        title: title || 'Wikipedia',
        url: urls[i] ?? '#',
        snippet: Array.isArray(descriptions) && descriptions[i] ? descriptions[i] : 'Wikipedia result.',
        source: 'Wikipedia',
      }));
    } catch (e) {
      console.warn('Wikipedia fallback failed:', e);
    }

    // Last resort: return a single result that opens search in a new tab
    const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
    return [{
      title: `Search "${q}" on the web`,
      url: searchUrl,
      snippet: 'Open DuckDuckGo in a new tab to search. API search did not return results.',
      source: 'Open in browser',
    }];
  }

  /** Returns the Scribd search URL for a query (opens in external browser). No API key; Scribd no longer issues keys. */
  static getScribdSearchUrl(query: string): string {
    const q = (query || '').trim();
    return `https://www.scribd.com/search-documents?query=${encodeURIComponent(q || '')}`;
  }

  // Fix: Implemented searchLocationIntel with Google Maps grounding for Gemini 2.5 series.
  static async searchLocationIntel(query: string): Promise<any> {
    const ai = this.getAiClient();
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: query,
      config: {
        tools: [{ googleMaps: {} }],
      },
    });
    return {
      text: response.text,
      groundingChunks: response.candidates?.[0]?.groundingMetadata?.groundingChunks
    };
  }

  static async findProfileImage(name: string): Promise<string[]> {
    const ai = this.getAiClient();
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Find public image URLs and official photos for the entity: "${name}". List the URLs clearly.`,
      config: { tools: [{ googleSearch: {} }] },
    });
    // Extracting potential URLs from grounding metadata
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    return chunks.map((c: any) => c.web?.uri).filter(Boolean);
  }

  // Fix: Implemented generateVisual using the gemini-2.5-flash-image model.
  static async generateVisual(prompt: string): Promise<string> {
    const ai = this.getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [{ text: prompt }]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9"
        }
      }
    });
    
    // Iterate parts to find the image payload.
    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    throw new Error("No image data returned from model.");
  }

  // Fix: Implemented generateVideoBriefing using the veo-3.1-fast-generate-preview model.
  static async generateVideoBriefing(prompt: string): Promise<string> {
    const ai = this.getAiClient();
    let operation = await ai.models.generateVideos({
      model: 'veo-3.1-fast-generate-preview',
      prompt: prompt,
      config: {
        numberOfVideos: 1,
        resolution: '720p',
        aspectRatio: '16:9'
      }
    });

    // Long-polling for video operation completion.
    while (!operation.done) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      operation = await ai.operations.getVideosOperation({ operation: operation });
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    const response = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }

  static async generateForensicWiki(personName: string, docContexts: string[]): Promise<Partial<ForensicWiki>> {
    const ai = this.getAiClient();
    const prompt = `Generate forensic profile for "${personName}":\n${docContexts.join('\n---\n')}`;
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bio: { type: Type.STRING },
            keySignals: { type: Type.ARRAY, items: { type: Type.STRING } },
            valuation: { type: Type.NUMBER }
          }
        }
      }
    });
    return JSON.parse(response.text || '{}');
  }

  static async generateAiHypothesis(documents: DocumentData[], logic: CaseLogic, canvasNodes: CanvasNode[], canvasLinks: CanvasLink[]): Promise<string> {
    const ai = this.getAiClient();
    const prompt = `Synthesize master hypothesis.\nDATA: ${documents.map(d => `[${d.title}]: ${d.aiContext}`).join('\n')}`;
    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: { thinkingConfig: { thinkingBudget: 15000 } } 
    });
    return response.text || "Inconclusive results.";
  }
}
