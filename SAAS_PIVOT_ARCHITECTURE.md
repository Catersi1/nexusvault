# Documind Nexus — Cloud SaaS Pivot Architecture Plan

**Prepared:** April 1, 2026
**Current version:** 4.4.0
**Target:** Multi-tenant SaaS on Supabase + Vercel with Stripe billing

---

## 1. Executive Summary

Documind Nexus is currently a powerful frontend-only forensic intelligence app: zero backend, browser-only persistence (IndexedDB + localStorage), and AI running locally or via raw API keys. The goal of this pivot is to transform it into a hosted, multi-tenant SaaS product where:

- Users sign up, log in, and own their vaults in the cloud
- Documents and case data persist across devices and browsers
- Paid tiers unlock AI features, larger vaults, and team access
- Structured investigation data can be exported and sold to AI training companies
- The app remains fully offline-capable for Pro users who prefer local mode

The stack stays largely the same. The only new infrastructure is **Supabase** (auth + Postgres + Storage) and **Stripe** (billing). Deployment is on **Vercel**.

---

## 2. Current State Analysis

### What's Already Built (keep it all)

| Layer | Current Implementation |
|-------|------------------------|
| Frontend | React 19, TypeScript, Vite 6 — solid, production-ready |
| Persistence | IndexedDB (VaultService) + localStorage mirror |
| AI providers | Gemini, Claude, Grok, Kimi, Ollama, LM Studio, WebLLM (offline) |
| RAG | RagService + ragEmbeddingConfig — vector search already built |
| Graph | GraphService, Neo4j bridge, react-force-graph |
| NLP | TranslationService (NLLB), TransformersNerService, GeminiService NER |
| UI | 12+ tabs, ForensicCanvas, IntelligenceWiki, PublicMarketplace |
| Monetization hooks | `PremiumTools.tsx`, `CostEstimator.tsx` already exist |

### Key Gaps for SaaS

1. **No auth** — anyone opening the URL gets full access; no user identity
2. **No cloud storage** — data lives in the browser; closing it can lose everything
3. **No multi-tenancy** — all data is a single flat vault, not per-user
4. **No billing** — PremiumTools UI exists but no payment gate
5. **No API** — can't expose data to external buyers or team members
6. **No deployment** — app runs locally only

---

## 3. Target Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        VERCEL (Frontend)                         │
│   React 19 + Vite   →   documind-nexus.app (custom domain)      │
└────────────────────────────┬────────────────────────────────────┘
                             │ HTTPS
┌────────────────────────────▼────────────────────────────────────┐
│                     SUPABASE (Backend)                           │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │  Auth         │  │  Postgres DB  │  │  Storage             │  │
│  │  (email/OAuth)│  │  (vault data) │  │  (PDF files, pages) │  │
│  └──────────────┘  └──────────────┘  └──────────────────────┘  │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  Edge Functions (Supabase serverless)                     │   │
│  │  - /ai-proxy   (server-side AI calls, key never exposed) │   │
│  │  - /export-training-data  (AI training data packager)    │   │
│  │  - /stripe-webhook  (subscription events)                │   │
│  └──────────────────────────────────────────────────────────┘   │
└────────────────────────────┬────────────────────────────────────┘
                             │
┌────────────────────────────▼────────────────────────────────────┐
│                       STRIPE                                     │
│   Free / Pro ($29/mo) / Team ($99/mo) subscription billing       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. Supabase Database Schema

### 4.1 Tables

```sql
-- User profiles (extends Supabase auth.users)
CREATE TABLE profiles (
  id UUID REFERENCES auth.users PRIMARY KEY,
  display_name TEXT,
  plan TEXT DEFAULT 'free',           -- 'free' | 'pro' | 'team'
  stripe_customer_id TEXT,
  vault_size_bytes BIGINT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Documents (the core entity)
CREATE TABLE documents (
  id TEXT PRIMARY KEY,                -- preserves existing doc-${Date.now()} IDs
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  doc_category TEXT DEFAULT 'Pending Ingestion',
  status TEXT DEFAULT 'pending',
  size TEXT,
  ocr_progress INT DEFAULT 0,
  has_ai_analysis BOOLEAN DEFAULT FALSE,
  ai_context TEXT,
  manual_context TEXT,
  text_content TEXT,
  manual_summary TEXT,
  translated_text TEXT,
  publisher TEXT,
  author TEXT,
  importance_score INT,
  investigation_priority TEXT DEFAULT 'Routine',
  verdict_slant TEXT DEFAULT 'Neutral',
  doc_bias TEXT DEFAULT 'None',
  significance_rationale TEXT,
  is_approved BOOLEAN DEFAULT FALSE,
  approved_at TIMESTAMPTZ,
  is_conflict BOOLEAN DEFAULT FALSE,
  is_duplicate BOOLEAN DEFAULT FALSE,
  entities JSONB DEFAULT '[]',
  locations JSONB DEFAULT '[]',
  timeline JSONB DEFAULT '[]',
  hot_words JSONB DEFAULT '[]',
  manual_signals JSONB DEFAULT '[]',
  info_found JSONB DEFAULT '[]',
  manual_facts JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- PDF files stored in Supabase Storage (reference only)
CREATE TABLE pdf_files (
  doc_id TEXT REFERENCES documents(id) ON DELETE CASCADE PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,         -- e.g. 'pdfs/{user_id}/{doc_id}.pdf'
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Case logic per user
CREATE TABLE case_logic (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE UNIQUE,
  hypothesis TEXT,
  ai_hypothesis TEXT,
  facts JSONB DEFAULT '[]',
  actors JSONB DEFAULT '[]',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Canvas nodes and links
CREATE TABLE canvas_state (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE UNIQUE,
  nodes JSONB DEFAULT '[]',
  links JSONB DEFAULT '[]',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Intelligence wikis
CREATE TABLE wikis (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT,
  category TEXT,
  bio TEXT,
  image_url TEXT,
  key_signals JSONB DEFAULT '[]',
  relationships JSONB DEFAULT '[]',
  supporting_doc_ids JSONB DEFAULT '[]',
  valuation INT DEFAULT 0,
  last_updated TIMESTAMPTZ DEFAULT NOW()
);

-- Bounties (Marketplace)
CREATE TABLE bounties (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT,
  description TEXT,
  reward_value NUMERIC,
  importance TEXT,
  status TEXT DEFAULT 'Open',
  answers JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RAG chunks (vectors)
CREATE TABLE rag_chunks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  doc_id TEXT REFERENCES documents(id) ON DELETE CASCADE,
  content TEXT,
  embedding VECTOR(1536),             -- pgvector extension
  created_at TIMESTAMPTZ DEFAULT NOW()
);
```

### 4.2 Row-Level Security (RLS)

Every table gets a policy like this — users can only see and modify their own data:

```sql
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users access own documents"
  ON documents FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
```

Apply the same pattern to: `pdf_files`, `case_logic`, `canvas_state`, `wikis`, `bounties`, `rag_chunks`.

### 4.3 Supabase Storage Buckets

| Bucket | Purpose | Access |
|--------|---------|--------|
| `pdfs` | Original uploaded PDF files | Private (RLS via signed URLs) |
| `page-previews` | JPEG page thumbnails | Private (signed URLs) |
| `exports` | AI training data ZIP exports | Private, signed URL on demand |

---

## 5. Migration Plan — Four Phases

### Phase 1 — Auth + Deploy (Week 1) ✅ Start Here

**Goal:** Get the app live and add user login. No data migration yet — users still use IndexedDB locally but can now create an account.

**Tasks:**
1. Create Supabase project (`documind-nexus`)
2. Enable Email + Google OAuth in Supabase Auth
3. Install `@supabase/supabase-js` in the project
4. Create `services/supabaseClient.ts` — singleton Supabase client
5. Create `components/AuthGate.tsx` — login/signup modal that wraps the app
6. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env.local`
7. Deploy to Vercel (connect GitHub repo, set env vars, auto-deploy on push)
8. Add custom domain (e.g. `app.documindnexus.com`)

**What changes:** App now has a login screen. After auth, it runs exactly as before (IndexedDB). No data moved yet.

**Estimated time:** 2–3 days
**Vercel cost:** Free tier (Hobby plan)
**Supabase cost:** Free tier (500MB DB, 1GB storage, 50K MAU)

---

### Phase 2 — Cloud Vault Sync (Weeks 2–3)

**Goal:** Replace IndexedDB as the source of truth with Supabase Postgres. Keep IndexedDB as an offline cache.

**Tasks:**
1. Create `services/cloudVaultService.ts` — wraps Supabase client, mirrors the existing `VaultService` API so the rest of the app doesn't change
2. Modify `VaultService` to write to **both** IndexedDB (local cache) and Supabase (source of truth) on every save
3. On app boot: if user is logged in and Supabase is reachable, hydrate from Supabase; otherwise fall back to IndexedDB (offline mode preserved)
4. Migrate PDF storage: `VaultService.savePdfFile()` → upload to `pdfs/{user_id}/{doc_id}.pdf` bucket; `getPdfFile()` → download via signed URL and cache in IndexedDB
5. Add a "Sync now" button in Settings → Vault showing last sync timestamp and conflict indicator
6. Add a one-time "Import local vault to cloud" flow for existing users

**Architecture note:** The `VaultService` already has a clean interface (`saveDocument`, `getAllDocuments`, `savePdfFile`, etc.). The cloud layer wraps this interface — the 12+ tabs and components never know the difference.

**Estimated time:** 1 week
**Supabase cost:** Still free tier for early users

---

### Phase 3 — Stripe Billing + Feature Gates (Week 4)

**Goal:** Monetize. Wire up `PremiumTools.tsx` (already exists) to real Stripe subscriptions.

#### Pricing Tiers

| Plan | Price | Limits | Features |
|------|-------|--------|----------|
| **Free** | $0/mo | 10 docs, 100MB storage, local AI only | All tabs, Ollama/WebLLM, 3 wiki profiles |
| **Pro** | $29/mo | 500 docs, 5GB storage, all AI providers | Gemini/Claude/Grok, RAG, full wiki, timeline export, training data export |
| **Team** | $99/mo | 3 users, 2000 docs, 20GB storage | Shared vault, team canvas, bounty marketplace, priority support |

**Tasks:**
1. Create Stripe products and prices (use Stripe MCP — already connected)
2. Create Supabase Edge Function `stripe-webhook` to handle `customer.subscription.updated`, `invoice.paid`, `invoice.payment_failed` — updates `profiles.plan`
3. Create Supabase Edge Function `create-checkout-session` — generates Stripe Checkout URL
4. In the app: `usePlan()` hook reads `profiles.plan` from Supabase; `PremiumTools.tsx` gates features behind plan check
5. Add `/settings/billing` tab showing current plan, usage (docs count, storage), and upgrade button
6. Implement hard limits: Free users hitting 10 docs see an upgrade prompt, not an error

**Estimated revenue at 50 Pro users:** $1,450/mo

---

### Phase 4 — AI Training Data Pipeline (Week 5–6)

**Goal:** Fulfill the second revenue stream — selling structured investigation data to AI companies.

**What makes this data valuable:**
- Documents with human-verified entity labels (Person, Org, Gov)
- Forensic relationship graphs (who is connected to whom, with what stance)
- Timeline events with date precision
- Trust scores, political bias labels, verdict classifications
- Multi-language documents (Tagalog ↔ English already supported)
- Investigator-annotated information bits (Insight, Crucial, Correction, Quote)

**Data Export Schema (JSONL, one record per document):**

```jsonl
{
  "doc_id": "doc-xxx",
  "title": "...",
  "full_text": "...",
  "translated_text": "...",
  "entities": [{"name": "...", "type": "Person|Org|Gov", "trust_score": 85}],
  "relationships": [{"from": "...", "to": "...", "type": "Opposition|Friend"}],
  "timeline": [{"date": "2025-01-15", "event": "..."}],
  "hot_words": [{"word": "...", "count": 12}],
  "verdict": "Guilty|Innocent|Neutral",
  "doc_bias": "Left|Right|Center|None",
  "investigation_priority": "Critical|High|Medium|Low|Routine",
  "info_bits": [{"type": "Crucial", "text": "..."}],
  "language": "en|tl",
  "forensic_role": "..."
}
```

**Tasks:**
1. Create Supabase Edge Function `export-training-data`:
   - Accepts `{ user_id, format: 'jsonl'|'parquet', date_range?, doc_ids? }`
   - Queries documents with `has_ai_analysis = true` and `status = 'complete'`
   - Assembles JSONL export, anonymizes PII on request, zips it
   - Uploads to `exports/` bucket, returns signed URL (24h expiry)
2. Add "Export for AI Training" button in Library → Export menu (Pro+ only)
3. Create a simple landing page section at `documindnexus.com/data` describing the dataset for potential buyers
4. Target buyers: Hugging Face dataset marketplace, Scale AI, Surge AI, AI2, direct outreach to labs training legal/forensic models

**Estimated value per dataset:** $500–$5,000 per bulk export depending on size and annotation quality

---

## 6. New Files to Create

```
services/
  supabaseClient.ts        ← Supabase singleton (VITE_SUPABASE_URL + ANON_KEY)
  cloudVaultService.ts     ← Cloud-aware vault layer wrapping existing VaultService
  stripeService.ts         ← Checkout session creation, plan checks

components/
  AuthGate.tsx             ← Login/signup modal
  PlanBadge.tsx            ← Shows current plan in header
  BillingSettings.tsx      ← Usage + upgrade UI (replaces/extends SettingsView)
  SyncStatus.tsx           ← Cloud sync indicator (last synced, conflicts)

hooks/
  usePlan.ts               ← Returns { plan, limits, canUseFeature(feature) }
  useAuth.ts               ← Returns { user, signIn, signOut, loading }
  useCloudSync.ts          ← Manages sync state, conflict resolution

supabase/
  migrations/
    001_initial_schema.sql
    002_rls_policies.sql
    003_pgvector.sql
  functions/
    stripe-webhook/index.ts
    create-checkout-session/index.ts
    export-training-data/index.ts
```

---

## 7. What Does NOT Change

This is important — 95% of the app stays exactly as-is:

- All 12 tabs and their components
- All AI service files (Gemini, Claude, Grok, Kimi, Ollama, LM Studio, WebLLM)
- RAG service and embedding config
- TranslationService (NLLB offline)
- Neo4j bridge (power users can still connect their own Neo4j)
- Offline mode — IndexedDB still works as local cache; the app is fully functional without internet
- All existing data types (DocumentData, ManualSignal, ForensicWiki, etc.) — they map directly to DB columns
- The "minimize API calls" and local-first logic — preserved and respected

---

## 8. Environment Variables (add to `.env.local` and Vercel)

```env
# Supabase
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...

# Stripe (public key safe to expose)
VITE_STRIPE_PUBLISHABLE_KEY=pk_live_...

# Supabase Edge Functions (server-side only, never in Vite)
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
GEMINI_API_KEY=...  (server-side proxy — users don't need their own key on Pro)
```

---

## 9. Deployment Checklist (Vercel)

- [ ] Connect GitHub repo to Vercel project
- [ ] Set all `VITE_*` env vars in Vercel dashboard
- [ ] Set `vite.config.ts` build output to `dist/` (already the default)
- [ ] Add `vercel.json` with SPA fallback: `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`
- [ ] Configure custom domain in Vercel + DNS
- [ ] Enable Vercel Analytics (free)
- [ ] Set up Vercel preview deployments for PRs

---

## 10. Cost Estimates (Monthly)

### Infrastructure at launch (0–100 users)

| Service | Plan | Cost |
|---------|------|------|
| Vercel | Hobby (or Pro at scale) | $0–$20 |
| Supabase | Free → Pro at ~500 users | $0–$25 |
| Stripe | 2.9% + 30¢ per transaction | ~$0 until paying users |
| Gemini API (server-side proxy for Pro) | Pay per token | ~$10–$50 |
| **Total** | | **~$10–$95/mo** |

### Revenue targets

| Milestone | Users | MRR |
|-----------|-------|-----|
| Launch | 10 Pro | $290 |
| Month 3 | 50 Pro | $1,450 |
| Month 6 | 100 Pro + 5 Team | $3,395 |
| Month 12 | 200 Pro + 20 Team | $7,780 |

---

## 11. Recommended Build Order

**This week (Phase 1):**
1. Create Supabase project
2. Add `supabaseClient.ts` + `AuthGate.tsx`
3. Deploy to Vercel with env vars
4. Smoke test auth (sign up, sign in, sign out)

**Next week (Phase 2):**
5. Write `cloudVaultService.ts`
6. Update `VaultService` to dual-write
7. Test vault sync on two different browsers

**Week 3 (Phase 3):**
8. Create Stripe products via Stripe MCP
9. Build `stripe-webhook` Edge Function
10. Wire `usePlan()` into `PremiumTools.tsx`

**Weeks 4–5 (Phase 4):**
11. Build `export-training-data` Edge Function
12. Launch dataset landing page
13. First outreach to AI data buyers

---

## 12. Key Decisions & Notes

**Keep offline-first.** Don't break the core power of this app. IndexedDB stays as a local cache. Users who never log in still get a working app. This is a feature, not a legacy problem — forensic investigators often work in air-gapped or low-connectivity environments.

**Don't move AI keys to the server yet in Phase 1.** Users can still bring their own Gemini key. In Phase 3, when Pro billing is live, the server-side AI proxy becomes the benefit that justifies the subscription: Pro users get AI without managing API keys.

**The RAG service is a sleeper asset.** The embedding + vector search infrastructure already built in `RagService.ts` + `ragEmbeddingConfig.ts` is production-grade. In the cloud version, RAG vectors go into Supabase's `pgvector` extension — no external vector DB needed.

**AI training data is the bigger bet.** A single bulk sale to an AI company of 10,000 forensically annotated documents could generate more revenue than months of SaaS subscriptions. Prioritize document quality and annotation completeness over document quantity.
