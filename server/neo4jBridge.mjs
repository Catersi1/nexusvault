/**
 * Local bridge between Documind Nexus (browser) and Neo4j.
 * Browsers cannot use the Bolt driver safely against arbitrary hosts; this service accepts HTTP JSON
 * and runs Cypher with neo4j-driver.
 *
 * Credentials: copy `.env.example` → `.env` (or `.env.local`) and set NEO4J_PASSWORD, or export vars:
 *   NEO4J_PASSWORD=yourpass npm run neo4j-bridge
 * Docker Neo4j: docker run -p7474:7474 -p7687:7687 -e NEO4J_AUTH=neo4j/yourpass neo4j:5-community
 */

import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import neo4j from 'neo4j-driver';
import { isAllowedBridgeOrigin } from './bridgeCors.mjs';

// Project root when started via `npm run neo4j-bridge` (cwd = package root)
dotenv.config();
dotenv.config({ path: '.env.local', override: true });

const PORT = Number(process.env.NEO4J_BRIDGE_PORT || 4747);
const HOST = process.env.NEO4J_BRIDGE_HOST || '127.0.0.1';
const URI = process.env.NEO4J_URI || 'neo4j://127.0.0.1:7687';
const USER = process.env.NEO4J_USER || 'neo4j';
const PASSWORD = process.env.NEO4J_PASSWORD || '';
const API_KEY = (process.env.NEO4J_BRIDGE_API_KEY || '').trim();

if (!PASSWORD) {
  console.warn(
    '[neo4j-bridge] NEO4J_PASSWORD is empty. Add it to `.env` or `.env.local` (see `.env.example`) or export NEO4J_PASSWORD before starting.'
  );
}

const driver = neo4j.driver(URI, neo4j.auth.basic(USER, PASSWORD));

/** Cypher LIMIT/SKIP params must be integers; plain JS numbers can serialize as floats (e.g. 8000.0). */
function intParam(n) {
  const x = Math.trunc(Number(n));
  if (!Number.isFinite(x)) return neo4j.int(0);
  return neo4j.int(Math.max(0, x));
}

function requireApiKey(req, res, next) {
  if (!API_KEY) return next();
  const key = req.headers['x-api-key'];
  if (key !== API_KEY) return res.status(401).json({ error: 'Invalid or missing x-api-key' });
  next();
}

const app = express();
app.use(cors({
  origin(origin, callback) {
    if (isAllowedBridgeOrigin(origin)) callback(null, true);
    else callback(null, false);
  },
}));
app.use(express.json({ limit: '50mb' }));

function batchArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function writeGraphNodesLinks(tx, nodes, links) {
  if (nodes.length) {
    for (const part of batchArray(nodes, 400)) {
      await tx.run(
        `
        UNWIND $nodes AS n
        MERGE (x:GraphNode {graphId: n.id})
        SET x.name = n.label,
            x.entityType = n.entityType,
            x.docIds = n.docIds,
            x.syncedAt = datetime()
        `,
        { nodes: part }
      );
    }
  }
  if (links.length) {
    for (const part of batchArray(links, 400)) {
      await tx.run(
        `
        UNWIND $links AS l
        MATCH (a:GraphNode {graphId: l.source})
        MATCH (b:GraphNode {graphId: l.target})
        MERGE (a)-[r:GRAPH_REL {relType: l.relType}]->(b)
        SET r.evidence = CASE WHEN l.evidence <> '' THEN l.evidence ELSE r.evidence END,
            r.syncedAt = datetime()
        `,
        { links: part }
      );
    }
  }
}

async function ensureNexusConstraints(session) {
  const stmts = [
    'CREATE CONSTRAINT nexus_document_docid IF NOT EXISTS FOR (d:NexusDocument) REQUIRE d.docId IS UNIQUE',
    'CREATE CONSTRAINT nexus_rag_entry IF NOT EXISTS FOR (r:NexusRagEntry) REQUIRE r.entryId IS UNIQUE',
    'CREATE CONSTRAINT nexus_vec_chunk IF NOT EXISTS FOR (c:NexusVectorChunk) REQUIRE c.chunkId IS UNIQUE',
    'CREATE CONSTRAINT nexus_wiki IF NOT EXISTS FOR (w:NexusWiki) REQUIRE w.wikiId IS UNIQUE',
    'CREATE CONSTRAINT nexus_case_note IF NOT EXISTS FOR (n:NexusCaseNote) REQUIRE n.noteId IS UNIQUE',
    'CREATE CONSTRAINT nexus_signal IF NOT EXISTS FOR (s:NexusManualSignal) REQUIRE s.signalKey IS UNIQUE',
    'CREATE CONSTRAINT nexus_infobit IF NOT EXISTS FOR (b:NexusInformationBit) REQUIRE b.bitKey IS UNIQUE',
  ];
  for (const cy of stmts) {
    try {
      await session.executeWrite((tx) => tx.run(cy));
    } catch (e) {
      console.warn('[neo4j-bridge] nexus constraint:', e.message || e);
    }
  }
}

app.get('/health', async (_req, res) => {
  try {
    await driver.verifyConnectivity();
    res.json({ ok: true, neo4jUri: URI, bridge: `http://${HOST}:${PORT}` });
  } catch (e) {
    res.status(503).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** Ensure uniqueness for MERGE */
async function ensureConstraint(session) {
  try {
    await session.executeWrite((tx) =>
      tx.run(
        'CREATE CONSTRAINT graphnode_graphid_unique IF NOT EXISTS FOR (n:GraphNode) REQUIRE n.graphId IS UNIQUE'
      )
    );
  } catch (e) {
    console.warn('[neo4j-bridge] constraint (may already exist):', e.message || e);
  }
}

/**
 * POST /sync
 * Body: { nodes: [{ id, label, type?, evidenceDocIds? }], links: [{ source, target, type?, evidence? }] }
 */
app.post('/sync', requireApiKey, async (req, res) => {
  const body = req.body || {};
  const rawNodes = Array.isArray(body.nodes) ? body.nodes : [];
  const rawLinks = Array.isArray(body.links) ? body.links : [];

  const nodes = rawNodes.map((n) => ({
    id: String(n.id || '').slice(0, 200),
    label: String(n.label || n.id || '').slice(0, 500),
    entityType: String(n.type || n.entityType || 'Other').slice(0, 80),
    docIds: Array.isArray(n.evidenceDocIds)
      ? n.evidenceDocIds.map((x) => String(x).slice(0, 120)).slice(0, 50)
      : [],
  })).filter((n) => n.id.length > 0);

  const links = rawLinks
    .map((l) => ({
      source: String(l.source || '').slice(0, 200),
      target: String(l.target || '').slice(0, 200),
      relType: String(l.type || l.relType || 'related').slice(0, 120),
      evidence: l.evidence != null ? String(l.evidence).slice(0, 500) : '',
    }))
    .filter((l) => l.source && l.target && l.source !== l.target);

  const session = driver.session();
  try {
    await ensureConstraint(session);
    await session.executeWrite(async (tx) => {
      await writeGraphNodesLinks(tx, nodes, links);
    });
    res.json({ ok: true, nodes: nodes.length, links: links.length });
  } catch (e) {
    console.error('[neo4j-bridge] /sync', e);
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  } finally {
    await session.close();
  }
});

/**
 * POST /sync/nexus-vault
 * Full vault push: knowledge graph + documents, curated RAG, embedded RAG chunks, wikis,
 * case notes, manual signals, information bits, and GraphNode→Document evidence links.
 */
app.post('/sync/nexus-vault', requireApiKey, async (req, res) => {
  const body = req.body || {};
  const g = body.graph || {};
  const rawNodes = Array.isArray(g.nodes) ? g.nodes : [];
  const rawLinks = Array.isArray(g.links) ? g.links : [];

  const graphNodes = rawNodes
    .map((n) => ({
      id: String(n.id || '').slice(0, 200),
      label: String(n.label || n.id || '').slice(0, 500),
      entityType: String(n.type || n.entityType || 'Other').slice(0, 80),
      docIds: Array.isArray(n.evidenceDocIds)
        ? n.evidenceDocIds.map((x) => String(x).slice(0, 120)).slice(0, 50)
        : [],
    }))
    .filter((n) => n.id.length > 0);

  const graphLinks = rawLinks
    .map((l) => ({
      source: String(l.source || '').slice(0, 200),
      target: String(l.target || '').slice(0, 200),
      relType: String(l.type || l.relType || 'related').slice(0, 120),
      evidence: l.evidence != null ? String(l.evidence).slice(0, 500) : '',
    }))
    .filter((l) => l.source && l.target && l.source !== l.target);

  const documents = (Array.isArray(body.documents) ? body.documents : []).map((d) => ({
    docId: String(d.docId || '').slice(0, 120),
    title: String(d.title || '').slice(0, 500),
    date: String(d.date || '').slice(0, 120),
    docType: String(d.docType || '').slice(0, 120),
    status: String(d.status || '').slice(0, 40),
    excerpt: String(d.excerpt || '').slice(0, 6500),
    hasAiAnalysis: !!d.hasAiAnalysis,
    manualSummary: String(d.manualSummary || '').slice(0, 4200),
    aiContext: String(d.aiContext || '').slice(0, 4200),
  })).filter((d) => d.docId.length > 0);

  const ragChunks = (Array.isArray(body.ragChunks) ? body.ragChunks : []).map((r) => ({
    entryId: String(r.id || '').slice(0, 120),
    title: String(r.title || '').slice(0, 300),
    category: String(r.category || '').slice(0, 120),
    content: String(r.content || '').slice(0, 12500),
  })).filter((r) => r.entryId.length > 0);

  const vectorChunks = (Array.isArray(body.vectorChunks) ? body.vectorChunks : []).map((c) => ({
    chunkId: String(c.id || '').slice(0, 120),
    text: String(c.text || '').slice(0, 6500),
    docId: String(c.docId || '').slice(0, 120),
    chunkType: String(c.chunkType || 'text').slice(0, 40),
  })).filter((c) => c.chunkId.length > 0);

  const wikis = (Array.isArray(body.wikis) ? body.wikis : []).map((w) => ({
    wikiId: String(w.wikiId || '').slice(0, 120),
    name: String(w.name || '').slice(0, 400),
    category: String(w.category || '').slice(0, 120),
    bio: String(w.bio || '').slice(0, 12500),
    valuation: typeof w.valuation === 'number' ? w.valuation : 0,
    supportingDocIds: Array.isArray(w.supportingDocIds)
      ? w.supportingDocIds.map((x) => String(x).slice(0, 120)).slice(0, 100)
      : [],
  })).filter((w) => w.wikiId.length > 0);

  const caseNotes = (Array.isArray(body.caseNotes) ? body.caseNotes : []).map((n) => ({
    noteId: String(n.noteId || '').slice(0, 120),
    kind: String(n.kind || 'note').slice(0, 40),
    text: String(n.text || '').slice(0, 8500),
  })).filter((n) => n.noteId.length > 0);

  const manualSignals = (Array.isArray(body.manualSignals) ? body.manualSignals : []).map((s) => ({
    signalKey: String(s.signalKey || '').slice(0, 220),
    docId: String(s.docId || '').slice(0, 120),
    category: String(s.category || '').slice(0, 80),
    value: String(s.value || '').slice(0, 500),
    trustScore: s.trustScore != null && s.trustScore !== '' ? Number(s.trustScore) : null,
    bias: String(s.bias || '').slice(0, 300),
  })).filter((s) => s.signalKey.length > 0 && s.docId.length > 0);

  const informationBits = (Array.isArray(body.informationBits) ? body.informationBits : []).map((b) => ({
    bitKey: String(b.bitKey || '').slice(0, 220),
    docId: String(b.docId || '').slice(0, 120),
    text: String(b.text || '').slice(0, 2100),
    bitType: String(b.bitType || '').slice(0, 40),
  })).filter((b) => b.bitKey.length > 0 && b.docId.length > 0);

  const session = driver.session();
  const counts = {
    graphNodes: graphNodes.length,
    graphLinks: graphLinks.length,
    documents: 0,
    ragChunks: 0,
    vectorChunks: 0,
    wikis: 0,
    caseNotes: 0,
    manualSignals: 0,
    informationBits: 0,
    evidenceLinks: 0,
  };

  try {
    await ensureConstraint(session);
    await ensureNexusConstraints(session);

    await session.executeWrite(async (tx) => {
      await writeGraphNodesLinks(tx, graphNodes, graphLinks);

      for (const part of batchArray(documents, 250)) {
        await tx.run(
          `
          UNWIND $docs AS d
          MERGE (x:NexusDocument {docId: d.docId})
          SET x.title = d.title,
              x.date = d.date,
              x.docType = d.docType,
              x.status = d.status,
              x.excerpt = d.excerpt,
              x.hasAiAnalysis = d.hasAiAnalysis,
              x.manualSummary = d.manualSummary,
              x.aiContext = d.aiContext,
              x.syncedAt = datetime()
          `,
          { docs: part }
        );
        counts.documents += part.length;
      }

      for (const part of batchArray(ragChunks, 200)) {
        await tx.run(
          `
          UNWIND $rows AS r
          MERGE (x:NexusRagEntry {entryId: r.entryId})
          SET x.title = r.title,
              x.category = r.category,
              x.content = r.content,
              x.source = 'curated_case_logic',
              x.syncedAt = datetime()
          `,
          { rows: part }
        );
        counts.ragChunks += part.length;
      }

      for (const part of batchArray(vectorChunks, 200)) {
        await tx.run(
          `
          UNWIND $rows AS c
          MERGE (x:NexusVectorChunk {chunkId: c.chunkId})
          SET x.text = c.text,
              x.chunkType = c.chunkType,
              x.syncedAt = datetime()
          WITH x, c
          WHERE c.docId <> ''
          MATCH (d:NexusDocument {docId: c.docId})
          MERGE (x)-[:FROM_DOCUMENT]->(d)
          `,
          { rows: part }
        );
        counts.vectorChunks += part.length;
      }

      for (const part of batchArray(wikis, 100)) {
        await tx.run(
          `
          UNWIND $rows AS w
          MERGE (x:NexusWiki {wikiId: w.wikiId})
          SET x.name = w.name,
              x.category = w.category,
              x.bio = w.bio,
              x.valuation = w.valuation,
              x.syncedAt = datetime()
          `,
          { rows: part }
        );
        counts.wikis += part.length;
      }

      for (const w of wikis) {
        if (!w.supportingDocIds.length) continue;
        await tx.run(
          `
          MATCH (wiki:NexusWiki {wikiId: $wikiId})
          UNWIND $docIds AS did
          MATCH (d:NexusDocument {docId: did})
          MERGE (wiki)-[:SUPPORTS_DOCUMENT]->(d)
          `,
          { wikiId: w.wikiId, docIds: w.supportingDocIds }
        );
      }

      for (const part of batchArray(caseNotes, 200)) {
        await tx.run(
          `
          UNWIND $rows AS n
          MERGE (x:NexusCaseNote {noteId: n.noteId})
          SET x.kind = n.kind,
              x.text = n.text,
              x.syncedAt = datetime()
          `,
          { rows: part }
        );
        counts.caseNotes += part.length;
      }

      for (const part of batchArray(manualSignals, 300)) {
        await tx.run(
          `
          UNWIND $rows AS s
          MERGE (x:NexusManualSignal {signalKey: s.signalKey})
          SET x.category = s.category,
              x.value = s.value,
              x.trustScore = s.trustScore,
              x.bias = s.bias,
              x.syncedAt = datetime()
          WITH x, s
          MATCH (d:NexusDocument {docId: s.docId})
          MERGE (x)-[:APPEARS_IN]->(d)
          `,
          { rows: part }
        );
        counts.manualSignals += part.length;
      }

      for (const part of batchArray(informationBits, 300)) {
        await tx.run(
          `
          UNWIND $rows AS b
          MERGE (x:NexusInformationBit {bitKey: b.bitKey})
          SET x.text = b.text,
              x.bitType = b.bitType,
              x.syncedAt = datetime()
          WITH x, b
          MATCH (d:NexusDocument {docId: b.docId})
          MERGE (x)-[:FROM_DOCUMENT]->(d)
          `,
          { rows: part }
        );
        counts.informationBits += part.length;
      }
    });

    // Keep evidence MERGE + count inside one write tx — do not call session.run() on this
    // session right after executeWrite() or the driver can error: "session with an open transaction".
    await session.executeWrite(async (tx) => {
      await tx.run(
        `
        MATCH (g:GraphNode)
        WHERE g.docIds IS NOT NULL AND size(g.docIds) > 0
        UNWIND g.docIds AS did
        MATCH (d:NexusDocument {docId: did})
        MERGE (g)-[r:EVIDENCE_IN]->(d)
        SET r.syncedAt = datetime()
        `
      );
      const evCount = await tx.run(`MATCH ()-[r:EVIDENCE_IN]->() RETURN count(r) AS c`);
      const evVal = evCount.records[0]?.get('c');
      counts.evidenceLinks =
        evVal != null && typeof evVal.toNumber === 'function' ? evVal.toNumber() : Number(evVal) || 0;
    });

    res.json({ ok: true, counts });
  } catch (e) {
    console.error('[neo4j-bridge] /sync/nexus-vault', e);
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  } finally {
    await session.close();
  }
});

/**
 * POST /query/neighbors
 * Body: { name: string, depth?: number }  — depth unused in v1 (single hop); reserved
 */
app.post('/query/neighbors', requireApiKey, async (req, res) => {
  const q = String(req.body?.name || '').trim();
  if (!q) return res.status(400).json({ error: 'name required' });

  const session = driver.session();
  try {
    const result = await session.run(
      `
      MATCH (n:GraphNode)
      WHERE toLower(n.name) CONTAINS toLower($q)
      WITH n LIMIT 8
      OPTIONAL MATCH (n)-[r:GRAPH_REL]-(m:GraphNode)
      RETURN n.graphId AS centerId,
             n.name AS centerName,
             n.entityType AS centerType,
             collect(DISTINCT {
               neighborId: m.graphId,
               neighborName: m.name,
               neighborType: m.entityType,
               relType: r.relType,
               evidence: r.evidence
             }) AS edges
      `,
      { q }
    );
    const rows = result.records.map((rec) => ({
      centerId: rec.get('centerId'),
      centerName: rec.get('centerName'),
      centerType: rec.get('centerType'),
      edges: (rec.get('edges') || []).filter((e) => e && e.neighborId),
    }));
    res.json({ ok: true, matches: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  } finally {
    await session.close();
  }
});

/**
 * POST /query/path
 * Body: { from: string, to: string, maxHops?: number }
 */
app.post('/query/path', requireApiKey, async (req, res) => {
  const from = String(req.body?.from || '').trim();
  const to = String(req.body?.to || '').trim();
  const maxHops = Math.min(15, Math.max(1, Number(req.body?.maxHops) || 8));
  if (!from || !to) return res.status(400).json({ error: 'from and to required' });

  const session = driver.session();
  try {
    const result = await session.run(
      `
      MATCH (a:GraphNode), (b:GraphNode)
      WHERE toLower(a.name) CONTAINS toLower($from) AND toLower(b.name) CONTAINS toLower($to) AND a <> b
      WITH a, b LIMIT 12
      MATCH p = shortestPath((a)-[:GRAPH_REL*..${maxHops}]-(b))
      RETURN [x IN nodes(p) | {id: x.graphId, name: x.name, type: x.entityType}] AS nodePath,
             length(p) AS hops
      LIMIT 5
      `,
      { from, to }
    );
    const toNum = (v) => {
      if (v == null) return 0;
      if (typeof v === 'number') return v;
      if (typeof v === 'object' && typeof v.toNumber === 'function') return v.toNumber();
      return Number(v);
    };
    const paths = result.records.map((rec) => ({
      nodes: rec.get('nodePath'),
      hops: toNum(rec.get('hops')),
    }));
    res.json({ ok: true, paths });
  } catch (e) {
    // shortestPath throws if no path
    const msg = e instanceof Error ? e.message : String(e);
    if (/no path|Path not found/i.test(msg)) {
      return res.json({ ok: true, paths: [] });
    }
    res.status(500).json({ ok: false, error: msg });
  } finally {
    await session.close();
  }
});

/**
 * GET /export?maxNodes=5000&maxRels=15000
 * Returns all GraphNode + GRAPH_REL rows for spreadsheet / library views (browser).
 */
app.get('/export', requireApiKey, async (req, res) => {
  const maxNodes = Math.min(50_000, Math.max(1, Math.trunc(Number(req.query.maxNodes) || 5_000)));
  const maxRels = Math.min(100_000, Math.max(1, Math.trunc(Number(req.query.maxRels) || 15_000)));

  const session = driver.session();
  try {
    const nodesR = await session.run(
      `
      MATCH (n:GraphNode)
      RETURN n.graphId AS id,
             n.name AS name,
             n.entityType AS type,
             n.docIds AS docIds
      ORDER BY n.name
      LIMIT $maxNodes
      `,
      { maxNodes: intParam(maxNodes) }
    );
    const nodes = nodesR.records.map((rec) => {
      const raw = rec.get('docIds');
      const docIds = Array.isArray(raw) ? raw.map((x) => String(x)) : [];
      return {
        id: rec.get('id'),
        name: rec.get('name'),
        type: rec.get('type'),
        docIds,
      };
    });

    const relsR = await session.run(
      `
      MATCH (a:GraphNode)-[r:GRAPH_REL]->(b:GraphNode)
      RETURN a.graphId AS source,
             b.graphId AS target,
             r.relType AS relType,
             r.evidence AS evidence
      LIMIT $maxRels
      `,
      { maxRels: intParam(maxRels) }
    );
    const relationships = relsR.records.map((rec) => ({
      source: rec.get('source'),
      target: rec.get('target'),
      type: rec.get('relType'),
      evidence: rec.get('evidence') || '',
    }));

    const includeVault = req.query.vault === '1' || req.query.includeVault === '1';
    let vault = undefined;
    if (includeVault) {
      const limDoc = 4000;
      const limRag = 2000;
      const limVec = 4000;
      const limWiki = 500;
      // One query at a time per session (driver forbids concurrent run() on the same session).
      const dR = await session.run(
        `
        MATCH (d:NexusDocument)
        RETURN d.docId AS docId, d.title AS title, d.date AS date, d.status AS status,
               substring(coalesce(d.excerpt, ''), 0, 280) AS excerptPreview
        ORDER BY d.title
        LIMIT $lim
        `,
        { lim: intParam(limDoc) }
      );
      const rR = await session.run(
        `
        MATCH (r:NexusRagEntry)
        RETURN r.entryId AS id, r.title AS title, r.category AS category,
               substring(coalesce(r.content, ''), 0, 220) AS preview
        ORDER BY r.title
        LIMIT $lim
        `,
        { lim: intParam(limRag) }
      );
      const vR = await session.run(
        `
        MATCH (c:NexusVectorChunk)
        RETURN c.chunkId AS id, c.chunkType AS chunkType,
               substring(coalesce(c.text, ''), 0, 220) AS preview
        ORDER BY c.chunkId
        LIMIT $lim
        `,
        { lim: intParam(limVec) }
      );
      const wR = await session.run(
        `
        MATCH (w:NexusWiki)
        RETURN w.wikiId AS id, w.name AS name, w.category AS category, w.valuation AS valuation,
               substring(coalesce(w.bio, ''), 0, 200) AS bioPreview
        ORDER BY w.name
        LIMIT $lim
        `,
        { lim: intParam(limWiki) }
      );
      const cnR = await session.run(
        `
        MATCH (n:NexusCaseNote)
        RETURN n.noteId AS id, n.kind AS kind, substring(coalesce(n.text, ''), 0, 240) AS preview
        ORDER BY n.noteId
        LIMIT 500
        `
      );
      const sigR = await session.run(
        `
        MATCH (s:NexusManualSignal)
        RETURN s.signalKey AS id, s.category AS category, s.value AS value
        ORDER BY s.value
        LIMIT 3000
        `
      );
      const bitR = await session.run(
        `
        MATCH (b:NexusInformationBit)
        RETURN b.bitKey AS id, b.bitType AS bitType, substring(coalesce(b.text, ''), 0, 200) AS preview
        ORDER BY b.bitKey
        LIMIT 2000
        `
      );
      const toVal = (v) => (v != null && typeof v.toNumber === 'function' ? v.toNumber() : v);
      vault = {
        documents: dR.records.map((rec) => ({
          docId: rec.get('docId'),
          title: rec.get('title'),
          date: rec.get('date'),
          status: rec.get('status'),
          excerptPreview: rec.get('excerptPreview') || '',
        })),
        ragEntries: rR.records.map((rec) => ({
          id: rec.get('id'),
          title: rec.get('title'),
          category: rec.get('category'),
          preview: rec.get('preview') || '',
        })),
        vectorChunks: vR.records.map((rec) => ({
          id: rec.get('id'),
          chunkType: rec.get('chunkType'),
          preview: rec.get('preview') || '',
        })),
        wikis: wR.records.map((rec) => ({
          id: rec.get('id'),
          name: rec.get('name'),
          category: rec.get('category'),
          valuation: toVal(rec.get('valuation')),
          bioPreview: rec.get('bioPreview') || '',
        })),
        caseNotes: cnR.records.map((rec) => ({
          id: rec.get('id'),
          kind: rec.get('kind'),
          preview: rec.get('preview') || '',
        })),
        manualSignals: sigR.records.map((rec) => ({
          id: rec.get('id'),
          category: rec.get('category'),
          value: rec.get('value'),
        })),
        informationBits: bitR.records.map((rec) => ({
          id: rec.get('id'),
          bitType: rec.get('bitType'),
          preview: rec.get('preview') || '',
        })),
      };
    }

    res.json({ ok: true, nodes, relationships, limits: { maxNodes, maxRels }, vault });
  } catch (e) {
    console.error('[neo4j-bridge] /export', e);
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  } finally {
    await session.close();
  }
});

app.listen(PORT, HOST, () => {
  console.log(`[neo4j-bridge] http://${HOST}:${PORT}  →  Neo4j ${URI}`);
  if (API_KEY) console.log('[neo4j-bridge] API key required (x-api-key header)');
});

process.on('SIGINT', async () => {
  await driver.close();
  process.exit(0);
});
