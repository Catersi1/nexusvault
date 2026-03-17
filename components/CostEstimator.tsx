import React, { useEffect, useState } from 'react';
import type { LLMProvider } from '../services/ollamaService';
import type { DocumentData } from '../types';
import { VaultService } from '../services/vaultService';

interface Props {
  provider: LLMProvider;
  minimizeApiCalls: boolean;
  ragEnabled: boolean;
}

const CostEstimator: React.FC<Props> = ({ provider, minimizeApiCalls, ragEnabled }) => {
  const rows = [
    {
      id: 'gemini',
      label: 'Gemini',
      pricing: '~$0.25 / 1M input, ~$0.75 / 1M output (varies by model)',
      note: 'Good general-purpose cloud model. Minimize API + RAG can often avoid full runs.',
      inPerM: 0.25,
      outPerM: 0.75,
    },
    {
      id: 'grok',
      label: 'Grok (xAI)',
      pricing: '~$1 / 1M input, ~$5 / 1M output',
      note: 'Best for X/Twitter style + open web reasoning. Free tier is limited; heavy use is paid.',
      inPerM: 1.0,
      outPerM: 5.0,
    },
    {
      id: 'kimi',
      label: 'Kimi (Moonshot)',
      pricing: '~$0.8 / 1M input, ~$3 / 1M output',
      note: 'Strong for Chinese/Tagalog multilingual docs. Check moonshot.ai pricing for exact 2026 rates.',
      inPerM: 0.8,
      outPerM: 3.0,
    },
    {
      id: 'claude',
      label: 'Claude',
      pricing: 'Haiku: low cost; Sonnet: mid-range (see anthropic.com/pricing)',
      note: 'Fast + safe. Great for long-case reasoning and cautious summaries.',
      inPerM: 0.5,
      outPerM: 2.0,
    },
  ];

  const activeRow = rows.find(r => r.id === provider) ?? rows[0];
  const minimizeLabel = minimizeApiCalls ? 'ON (cache + local tools first)' : 'OFF (send full runs)';
  const ragLabel = ragEnabled ? 'ON (shorter prompts with vault context)' : 'OFF (no retrieval context)';

  const [loading, setLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingChars, setPendingChars] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const docs = await VaultService.getAllDocuments();
        if (cancelled) return;
        const pending = (docs as DocumentData[]).filter(d => !d.hasAiAnalysis);
        const chars = pending.reduce((sum, d) => {
          const text = (d.textContent || d.aiContext || '').toString();
          return sum + text.length;
        }, 0);
        setPendingCount(pending.length);
        setPendingChars(chars);
      } catch {
        // best-effort only; leave counts at 0
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const approxTokensTotal = pendingChars / 4; // rough 4 chars ≈ 1 token

  // Heuristic multipliers: minimize API + RAG reduce effective tokens sent to the cloud.
  let efficiencyFactor = 1;
  if (minimizeApiCalls) efficiencyFactor *= 0.4;
  if (ragEnabled) efficiencyFactor *= 0.7;

  const effectiveTokensIn = approxTokensTotal * efficiencyFactor;
  const effectiveTokensOut = effectiveTokensIn * 0.25; // assume ~25% of input as model output

  const costIn = (effectiveTokensIn / 1_000_000) * activeRow.inPerM;
  const costOut = (effectiveTokensOut / 1_000_000) * activeRow.outPerM;
  const totalCost = costIn + costOut;
  const avgPerDoc = pendingCount > 0 ? totalCost / pendingCount : 0;

  return (
    <section className="mt-4 p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40">
      <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2">
        API Cost Estimator (ballpark only)
      </h4>
      <p className="text-[9px] text-slate-500 dark:text-slate-400 mb-3">
        Estimates below cover only units that have not been analyzed by Run AI yet (hasAiAnalysis = false). Exact rates depend on provider&apos;s 2026 pricing.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[9px]">
        <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          <div className="font-black uppercase tracking-widest mb-1 text-slate-600 dark:text-slate-200">
            Active provider
          </div>
          <div className="text-slate-800 dark:text-slate-100 text-[10px] font-bold mb-1">
            {activeRow.label}
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            {activeRow.pricing}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-white/60 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          <div className="font-black uppercase tracking-widest mb-1 text-slate-600 dark:text-slate-200">
            Minimize API calls
          </div>
          <div className="text-slate-800 dark:text-slate-100 text-[10px] font-bold mb-1">
            {minimizeLabel}
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            When on, DocuMind Nexus prefers offline NER / RAG and cached responses before sending a new cloud request.
          </div>
        </div>
        <div className="p-3 rounded-xl bg-white/60 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          <div className="font-black uppercase tracking-widest mb-1 text-slate-600 dark:text-slate-200">
            RAG context
          </div>
          <div className="text-slate-800 dark:text-slate-100 text-[10px] font-bold mb-1">
            {ragLabel}
          </div>
          <div className="text-slate-500 dark:text-slate-400">
            When on, cloud calls receive a compressed vault context instead of the full document, reducing tokens for large cases.
          </div>
        </div>
        <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 md:col-span-3">
          <div className="flex flex-wrap justify-between items-baseline gap-3">
            <div>
              <div className="font-black uppercase tracking-widest mb-1 text-slate-600 dark:text-slate-200">
                Library cost estimate
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {loading
                  ? 'Scanning vault…'
                  : pendingCount === 0
                    ? 'All units already have Run AI analysis. No additional cloud cost expected.'
                    : `${pendingCount} unit(s) pending Run AI • ~${Math.round(approxTokensTotal / 1000)}K raw tokens before minimization.`}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Estimated cost to process remaining units
              </div>
              <div className="text-lg font-black text-slate-900 dark:text-slate-100">
                ${totalCost.toFixed(2)}
              </div>
              {pendingCount > 0 && (
                <div className="text-[9px] text-slate-500 dark:text-slate-400">
                  ≈ ${avgPerDoc.toFixed(2)} per unit (effective tokens after Minimize API / RAG)
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default CostEstimator;

