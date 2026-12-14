
// GeminiService.ts: Core intelligence orchestration layer for the Nexus Vault.
import { GoogleGenAI, Type, GenerateContentResponse, Modality } from "@google/genai";
import { textItemsToLines } from "../pipeline/textLines";
import { DocumentData, CaseLogic, CanvasNode, CanvasLink, ForensicWiki } from "../types";

export class GeminiService {
  /** Whether a Gemini API key is configured (for Run AI pre-flight). */
  static hasGeminiApiKey(): boolean {
    const key = process.env.API_KEY;
    return typeof key === 'string' && key.trim().length > 0;
  }

  private static getAiClient() {
    const apiKey = process.env.API_KEY;
    if (!apiKey || String(apiKey).trim() === '') {
      throw new Error('API key not set. Add GEMINI_API_KEY to .env and restart the dev server.');
    }
    return new GoogleGenAI({ apiKey });
  }

  static async extractTextFromPDF(file: File, onProgress?: (percent: number) => void): Promise<{ text: string, previews: string[] }> {
    if (!window.pdfjsLib) throw new Error("PDF Engine not initialized");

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
          const pageText = textItemsToLines(textContent.items);
          fullText += `[PAGE ${i}]\n${pageText}\n\n`;
        }
        
        if (i <= 15) { // Limit previews to save memory
          const viewport = page.getViewport({ scale: 1.25 });
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (context) {
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            await page.render({ canvasContext: context, viewport: viewport }).promise;
            previews.push(canvas.toDataURL('image/jpeg', 0.82));
          }
        }
        page.cleanup();
      }
      return { text: fullText.trim(), previews };
    } catch (err) {
      throw new Error("PDF mapping failure.");
    }
  }

  /** Common words that are not people/orgs (reduce false positives). */
  private static readonly ENTITY_STOPWORDS = new Set([
    'the', 'and', 'for', 'with', 'from', 'this', 'that', 'have', 'has', 'had', 'were', 'been', 'being',
    'section', 'chapter', 'page', 'document', 'report', 'memo', 'letter', 'date', 'reference', 'subject',
    'table', 'figure', 'note', 'footnote', 'appendix', 'example', 'number', 'total', 'general', 'other',
    'first', 'last', 'new', 'same', 'such', 'some', 'each', 'every', 'both', 'most', 'more', 'only',
    'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'today', 'yesterday',
    'none', 'unknown', 'anonymous', 'confidential', 'redacted', 'exhibit', 'attachment', 'copyright', 'reprinted'
  ]);

  /** True if the value looks like a non-entity (stopword, number, section header, etc.). Used to clean up Signal Ledger. */
  static isLikelyNonEntity(value: string): boolean {
    if (!value || typeof value !== 'string') return true;
    const v = value.trim();
    if (v.length < 2) return true;
    if (/^\d+$/.test(v)) return true;
    if (/^(?:section|chapter|page|appendix|part|volume|no\.?)\s*[\d\w]*$/i.test(v)) return true;
    const firstWord = v.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (this.ENTITY_STOPWORDS.has(firstWord) || this.ENTITY_STOPWORDS.has(v.toLowerCase())) return true;
    if (v.split(/\s+/).every(w => /^\d+$/.test(w) || this.ENTITY_STOPWORDS.has(w.toLowerCase()))) return true;
    return false;
  }

  /** Join a capitalized word that OCR wrapped onto its own next line. */
  static repairOcrWraps(text: string): string {
    const lines = (text || '').replace(/\r\n/g, '\n').split('\n');
    const out: string[] = [];
    for (const line of lines) {
      const prev = out[out.length - 1];
      const single = /^[A-Z][a-z]{1,40}$/.test(line.trim());
      const prevOpen = !!prev && /[A-Za-z]$/.test(prev.trim()) && !/[.!?]$/.test(prev.trim());
      if (single && prevOpen) out[out.length - 1] = `${prev.trimEnd()} ${line.trim()}`;
      else out.push(line);
    }
    return out.join('\n');
  }

  private static readonly PLACE_NAMES = new Set([
    'new york', 'los angeles', 'chicago', 'boston', 'san francisco', 'washington',
  ]);

  private static titleCaseToken(token: string): string {
    if (/^[A-Z]\.$/.test(token)) return token;
    return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
  }

  /** Extract people, organizations, and government bodies from text (used by OCR and NLP). */
  static extractPeopleAndOrgs(text: string): { name: string; type: 'Person' | 'Org' }[] {
    if (!text || text.length < 20) return [];
    const entitySet = new Map<string, 'Person' | 'Org'>();
    const normalize = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 60);
    const isStop = (s: string) => this.ENTITY_STOPWORDS.has(s.toLowerCase()) || /^\d+$/.test(s);

    text = this.repairOcrWraps(text);
    const isPlace = (name: string) => this.PLACE_NAMES.has(name.toLowerCase());
    const orgSuffix = /\b(Inc\.?|Corp\.?|Ltd\.?|LLC|L\.?L\.?C\.?|Co\.?|Company|Group|Association|Foundation|Institute|Council|Committee|Department|Agency|Corporation|Bureau|Authority|Administration|Office|Division)\s*$/i;
    const govPrefix = /^(?:Department|Agency|Bureau|Office|Ministry|Committee|Council|Administration|Federal|National)\s+of\s+/i;
    const remember = (rawName: string, type: 'Person' | 'Org') => {
      const name = normalize(rawName);
      if (name.length < 4 || isPlace(name) || isStop(name.split(/\s+/)[0])) return;
      if (!entitySet.has(name)) entitySet.set(name, type);
    };

    // 1) Title + capitalized name: "Mr. John Smith", "Dr. Jane Doe", "Prof. X", "MR. JOHN SMITH"
    const titlePattern = /\b(?:Mr|Mrs|Ms|Dr|Prof|Sen|Rep|Gov|Sec|Gen|Col|Lt)\.?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}|[A-Z]{2,}(?:\s+[A-Z]{2,}){0,3})(?=[.\s,]|$)/g;
    let m: RegExpExecArray | null;
    while ((m = titlePattern.exec(text)) !== null) {
      remember(m[1].split(/\s+/).map((token) => this.titleCaseToken(token)).join(' '), 'Person');
    }

    // 1b) "Vargas, Elena" and "Lee, Ann Marie". Not "Foundation, Inc".
    const commaName = /\b([A-Z][a-z]{1,40}),\s+([A-Z][a-z]{1,40}(?:\s+[A-Z][a-z]{1,40})?)(?=[.\s,]|$)/g;
    const commaTails = new Set<string>();
    while ((m = commaName.exec(text)) !== null) {
      if (/^(inc|corp|ltd|llc|co)$/i.test(m[2].split(/\s+/).pop() || '')) continue;
      remember(`${m[1]}, ${m[2]}`, 'Person');
      commaTails.add(normalize(m[2]));
    }

    // 1c) "J. Smith" is not "John Smith".
    const initialName = /\b([A-Z]\.\s+[A-Z][a-z]{1,40})\b/g;
    while ((m = initialName.exec(text)) !== null) {
      remember(m[1], 'Person');
    }

    // 1d) All-caps runs: "ELENA VARGAS", "HARBOR FOUNDATION".
    const allCaps = /\b([A-Z]{2,}(?:\s+[A-Z]{2,}){1,4})\b/g;
    while ((m = allCaps.exec(text)) !== null) {
      const pretty = m[1].split(/\s+/).map((token) => this.titleCaseToken(token)).join(' ');
      const type: 'Person' | 'Org' = orgSuffix.test(pretty) || govPrefix.test(pretty) ? 'Org' : 'Person';
      remember(pretty, type);
    }

    // 2) Capitalized runs (2–5 words), prefer longer runs first for disambiguation
    const capRun = /(?:^|[.\t (])([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){1,4})(?=[.\s,)\]]|$)/gm;
    while ((m = capRun.exec(text)) !== null) {
      const raw = m[1].trim();
      if (raw.length < 4 || raw.length > 60) continue;
      const parts = raw.split(/\s+/);
      if (parts.some(p => isStop(p))) continue;
      const name = normalize(raw);
      if (entitySet.has(name) || commaTails.has(name) || isPlace(name)) continue;
      const type: 'Person' | 'Org' = govPrefix.test(name) || orgSuffix.test(name) || (parts.length === 1 && /[A-Z]/.test(name)) ? 'Org' : 'Person';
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

  /** Local NLP (no API): entities, dates/timeline, hot words, author, publisher. Same shape as analyzeDocument for drop-in use. Never throws. */
  static performLocalNer(filename: string, text: string | undefined | null): {
    suggested_title: string;
    doc_type: string;
    ai_context: string;
    full_ocr_text: string;
    entities: { name: string; type: string }[];
    locations: { name: string; lat: number; lng: number }[];
    timeline: { id?: string; date: string; event: string }[];
    hotWords: { word: string; count: number }[];
    author?: string;
    publisher?: string;
  } {
    const safeText = this.repairOcrWraps(typeof text === 'string' ? text : '');
    if (!safeText || safeText.length < 10) {
      return {
        suggested_title: filename || 'Document',
        doc_type: "Unclassified",
        ai_context: "Local NLP: insufficient text.",
        full_ocr_text: safeText,
        entities: [],
        locations: [],
        timeline: [],
        hotWords: [],
        author: undefined,
        publisher: undefined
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
    const datePatterns: { re: RegExp; norm: (d: string) => string }[] = [
      { re: /\b(\d{4}-\d{2}-\d{2})\b[:\s\-–—]*([^.\n]{5,200})/g, norm: (d) => d },
      { re: /\b(\d{1,2}\/\d{1,2}\/\d{2,4})\b[:\s\-–—]*([^.\n]{5,200})/g, norm: (d) => d },
      { re: /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b[:\s\-–—]*([^.\n]{5,200})/gi, norm: (d) => d.trim() },
      { re: /\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4})\b[:\s\-–—]*([^.\n]{5,200})/gi, norm: (d) => d.trim() },
      { re: /\b(Q[1-4]\s*\d{4})\b[:\s\-–—]*([^.\n]{8,200})/gi, norm: (d) => d.trim() },
    ];
    const seen = new Set<string>();
    let m: RegExpExecArray | null;
    for (const { re, norm } of datePatterns) {
      re.lastIndex = 0;
      try {
        while ((m = re.exec(safeText)) !== null) {
          const date = norm((m[1] ?? '').trim());
          const event = (m[3] ?? m[2] ?? '').trim().replace(/\s+/g, " ").slice(0, 200);
          if (!event || event.length < 5) continue;
          const key = `${date}|${event.slice(0, 50)}`;
          if (!seen.has(key)) {
            seen.add(key);
            timeline.push({ id: `local-${Date.now()}-${timeline.length}`, date, event });
          }
        }
      } catch {
        // skip this pattern on error
      }
    }
    // Event-like phrases without explicit date
    const eventPhrases = /(?:key\s+event|notable\s+development|agreed\s+that|announced\s+that|reported\s+that|stated\s+that|decided\s+to|signed\s+(?:a|the)|occurred\s+on)[:\s]*([^.\n]{10,180})/gi;
    while ((m = eventPhrases.exec(safeText)) !== null) {
      const event = m[1].trim().replace(/\s+/g, " ").slice(0, 200);
      const key = `event|${event.slice(0, 50)}`;
      if (!seen.has(key) && event.length >= 10) {
        seen.add(key);
        timeline.push({ id: `local-${Date.now()}-${timeline.length}`, date: '', event });
      }
    }

    const locations = this.extractLocationNames(safeText).map(name => ({ name, lat: 0, lng: 0 }));
    const { author, publisher } = this.extractAuthorAndPublisher(safeText);

    const firstSentence = safeText.replace(/\s+/g, " ").trim().split(/[.!?]+/).filter(Boolean)[0]?.slice(0, 300) ?? safeText.slice(0, 300);
    const summaryLine = firstSentence ? `${firstSentence}${firstSentence.length >= 300 ? '…' : ''}` : '(No extractable summary.)';
    return {
      suggested_title: filename || 'Document',
      doc_type: "Forensic Unit",
      ai_context: `Local extraction: ${entities.length} entities, ${locations.length} locations, ${timeline.length} events, ${hotWords.length} keywords. Summary: ${summaryLine}`,
      full_ocr_text: safeText,
      entities,
      locations,
      timeline,
      hotWords,
      author,
      publisher
    };
  }

  /** Extract author and publisher from document text (first ~2500 chars). Looks for common patterns. */
  static extractAuthorAndPublisher(text: string): { author?: string; publisher?: string } {
    const head = (text || '').slice(0, 2500).replace(/\r\n/g, '\n');
    let author: string | undefined;
    let publisher: string | undefined;
    const trim = (s: string) => {
      const cut = s.split(/\s+(?=(?:publisher|author|written by|prepared by)\b)/i)[0] || s;
      return cut.replace(/\s+/g, ' ').trim().replace(/[.,;:]+$/, '').slice(0, 120);
    };
    const patterns = [
      { re: /(?:^|\n)\s*author\s*[:\-]\s*([^\n]{2,100})/gi, set: (v: string) => { if (!author) author = trim(v); } },
      { re: /(?:^|\n)\s*by\s+([A-Z][A-Za-z\s\-'.]{2,80})(?=\s*[.\n]|$)/g, set: (v: string) => { if (!author) author = trim(v); } },
      { re: /(?:^|\n)\s*written\s+by\s*[:\-]?\s*([^\n]{2,100})/gi, set: (v: string) => { if (!author) author = trim(v); } },
      { re: /(?:^|\n)\s*prepared\s+by\s*[:\-]?\s*([^\n]{2,100})/gi, set: (v: string) => { if (!author) author = trim(v); } },
      { re: /(?:^|\n)\s*publisher\s*[:\-]\s*([^\n]{2,100})/gi, set: (v: string) => { if (!publisher) publisher = trim(v); } },
      { re: /(?:^|\n)\s*published\s+by\s*[:\-]?\s*([^\n]{2,100})/gi, set: (v: string) => { if (!publisher) publisher = trim(v); } },
      { re: /©\s*\d{4}\s+([A-Za-z0-9\s,&.\-']{2,80})(?=\s*[.\n]|$)/g, set: (v: string) => { if (!publisher) publisher = trim(v); } },
    ];
    for (const { re, set } of patterns) {
      re.lastIndex = 0;
      const m = re.exec(head);
      if (m?.[1]) set(m[1]);
    }
    return { author, publisher };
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
      /\b(?:in|at|from|near|nearby|outside)\s+([A-Z][A-Za-z\s\-']{2,50}?)(?=\s*[.,;)\]\n]|$)/g,
      /\b([A-Z][A-Za-z\s\-']+),\s*(?:[A-Z][A-Za-z\s\-']+|(?:USA|UK|US|U\.S\.|U\.K\.|California|Texas|New York|Florida|etc\.?))(?=\s*[.,;)\]\n]|$)/g,
      /\b(?:City|State|County|Province|Republic|District|Region)\s+of\s+([A-Z][A-Za-z\s\-']{2,50}?)(?=\s*[.,;)\]\n]|$)/gi,
      /\b([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*)[ \t]+(?:Street|St\.?|Avenue|Ave|Boulevard|Blvd|Road|Rd|Drive|Dr\.|Lane|Ln|Place|Pl|Square|Sq|Park|Highway|Hwy)\b/g,
      /\b((?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+County)(?=\s*[.,;)\]\n]|$)/gi,
      /\b(?:Washington|London|Paris|Berlin|Tokyo|Moscow|Beijing|New York|Los Angeles|Chicago|Houston|San Francisco|Boston|Philadelphia|Phoenix|Seattle)\b/g,
    ];
    for (const re of patterns) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      try {
        while ((m = re.exec(text)) !== null) {
          const raw = m[1] != null ? m[1].trim() : m[0].trim();
          const name = add(raw);
          if (name) out.push(name);
        }
      } catch {
        // skip
      }
    }
    return out.slice(0, 40);
  }

  /** Geocode place names via OpenStreetMap Nominatim when online. Offline names stay at 0,0 and are not sent. */
  static async geocodeLocations(names: string[]): Promise<{ name: string; lat: number; lng: number }[]> {
    const unique = Array.from(new Set(names.map(n => n.trim()).filter(Boolean))).slice(0, 15);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return unique.map((name) => ({ name, lat: 0, lng: 0 }));
    }
    const results: { name: string; lat: number; lng: number }[] = [];
    for (let i = 0; i < unique.length; i++) {
      const name = unique[i];
      let reachedNetwork = false;
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(name)}&limit=1`;
        const res = await fetch(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'DocumindNexus/1.0' } });
        reachedNetwork = true;
        if (!res.ok) {
          results.push({ name, lat: 0, lng: 0 });
        } else {
          const json = await res.json();
          if (Array.isArray(json) && json[0]?.lat != null && json[0]?.lon != null) {
            results.push({ name, lat: parseFloat(json[0].lat), lng: parseFloat(json[0].lon) });
          } else {
            results.push({ name, lat: 0, lng: 0 });
          }
        }
      } catch {
        results.push({ name, lat: 0, lng: 0 });
      }
      if (reachedNetwork && i < unique.length - 1) await new Promise(r => setTimeout(r, 1100));
    }
    return results;
  }

  static async analyzeDocument(filename: string, text: string, previews: string[] = []): Promise<any> {
    const ai = this.getAiClient();
    const parts: any[] = [{ text: `TASK: Forensic document analysis. Extract: (1) ai_context: 2-4 sentence summary of what the document is about, key parties, and main findings or events. (2) suggested_title, doc_type, author (document author if identifiable), publisher (publishing organization or imprint if identifiable), entities (people, organizations), locations, timeline (date + event), hotWords. Unit: "${filename}". Text: ${text.substring(0, 8000)}` }];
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
            author: { type: Type.STRING },
            publisher: { type: Type.STRING },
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
    if (!downloadLink) throw new Error('Video download link missing');
    const response = await fetch(downloadLink);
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

  static async generateAiHypothesis(documents: DocumentData[], logic: CaseLogic, canvasNodes: CanvasNode[], canvasLinks: CanvasLink[], ragContext?: string): Promise<string> {
    const ai = this.getAiClient();
    const docBlock = documents.map(d => `[${d.title}]: ${d.aiContext}`).join('\n');
    const ragBlock = ragContext?.trim()
      ? `\n\nUse the following case-logic definitions and context when synthesizing. Do not contradict them.\n---\n${ragContext}\n---\n\n`
      : '';
    const prompt = `You are a forensic analyst. Synthesize a single master hypothesis (2-5 sentences) that is consistent with the case logic context below (if any) and the document summaries. Be concise and factual.${ragBlock}\nDocument summaries:\n${docBlock}\n\nMaster hypothesis:`;
    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: { thinkingConfig: { thinkingBudget: 15000 } }
    });
    return response.text || "Inconclusive results.";
  }
}
