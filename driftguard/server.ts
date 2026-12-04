import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { PipelineEngine } from './server/pipelineEngine.ts';
import type { BrokerType, DriftPolicy, DriftScenarioType, SchemaField } from './src/types/pipeline.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_SCENARIOS = new Set<DriftScenarioType>([
  'normal',
  'new_fields',
  'type_change',
  'missing_fields',
  'nested_and_fahrenheit',
  'corrupt_payload',
]);

const VALID_BROKERS = new Set<BrokerType>(['kafka', 'kinesis']);
const VALID_POLICIES = new Set<DriftPolicy>([
  'AUTO_EVOLVE',
  'COERCE_AND_DEFAULT',
  'STRICT_QUARANTINE',
]);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const engine = new PipelineEngine();

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/state', (_req, res) => {
    res.json(engine.getSnapshot());
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendSnapshot = (snapshot: ReturnType<typeof engine.getSnapshot>) => {
      res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
    };

    sendSnapshot(engine.getSnapshot());
    const unsubscribe = engine.subscribe(sendSnapshot);

    const keepAlive = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  app.post('/api/ingest', (req, res) => {
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ error: 'Payload must be a valid JSON object.' });
      return;
    }
    const event = engine.ingestFromApi(payload as Record<string, unknown>);
    res.status(201).json({ event, snapshot: engine.getSnapshot() });
  });

  app.post('/api/scenario', (req, res) => {
    const scenario = req.body?.scenario as DriftScenarioType | undefined;
    if (!scenario || !VALID_SCENARIOS.has(scenario)) {
      res.status(400).json({ error: 'Invalid drift scenario requested.' });
      return;
    }
    const event = engine.triggerScenario(scenario);
    res.json({ event, snapshot: engine.getSnapshot() });
  });

  app.post('/api/config', (req, res) => {
    const body = req.body ?? {};
    const updates: Record<string, unknown> = {};

    if (typeof body.running === 'boolean') updates.running = body.running;
    if (typeof body.intervalMs === 'number' && body.intervalMs >= 600 && body.intervalMs <= 10000) {
      updates.intervalMs = body.intervalMs;
    }
    if (typeof body.broker === 'string' && VALID_BROKERS.has(body.broker as BrokerType)) {
      updates.broker = body.broker;
    }
    if (typeof body.driftPolicy === 'string' && VALID_POLICIES.has(body.driftPolicy as DriftPolicy)) {
      updates.driftPolicy = body.driftPolicy;
    }
    if (typeof body.driftProbability === 'number' && body.driftProbability >= 0 && body.driftProbability <= 1) {
      updates.driftProbability = body.driftProbability;
    }

    engine.updateConfig(updates);
    res.json(engine.getSnapshot());
  });

  app.post('/api/schema/register', (req, res) => {
    const changeSummary = typeof req.body?.changeSummary === 'string' ? req.body.changeSummary : '';
    const fields = req.body?.fields;
    if (!Array.isArray(fields) || fields.length === 0) {
      res.status(400).json({ error: 'Schema must include at least one field.' });
      return;
    }
    const validFields: SchemaField[] = fields
      .filter((f) => f && typeof f.name === 'string' && f.name.trim().length > 0)
      .map((f) => ({
        name: String(f.name).trim(),
        type: f.type ?? 'string',
        required: Boolean(f.required),
        defaultValue: f.defaultValue ?? null,
        unit: typeof f.unit === 'string' && f.unit.trim() ? f.unit.trim() : undefined,
        description: typeof f.description === 'string' ? f.description.trim() : '',
      }));

    if (validFields.length === 0) {
      res.status(400).json({ error: 'No valid schema fields provided.' });
      return;
    }

    const schema = engine.registerManualSchema(changeSummary, validFields);
    res.status(201).json({ schema, snapshot: engine.getSnapshot() });
  });

  app.post('/api/dlq/:id/replay', (req, res) => {
    const id = req.params.id;
    const patched = req.body?.patchedPayload;
    if (patched !== undefined && (!patched || typeof patched !== 'object' || Array.isArray(patched))) {
      res.status(400).json({ error: 'Patched payload must be a JSON object.' });
      return;
    }
    const event = engine.replayDlqRecord(id, patched as Record<string, unknown> | undefined);
    if (!event) {
      res.status(404).json({ error: 'Dead-letter queue record not found.' });
      return;
    }
    res.json({ event, snapshot: engine.getSnapshot() });
  });

  app.delete('/api/dlq/:id', (req, res) => {
    engine.dismissDlqRecord(req.params.id);
    res.json(engine.getSnapshot());
  });

  app.post('/api/alerts/:id/ack', (req, res) => {
    engine.acknowledgeAlert(req.params.id);
    res.json(engine.getSnapshot());
  });

  app.post('/api/alerts/ack-all', (_req, res) => {
    engine.acknowledgeAllAlerts();
    res.json(engine.getSnapshot());
  });

  app.post('/api/reset', (_req, res) => {
    engine.reset();
    res.json(engine.getSnapshot());
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`DriftGuard ingestion server listening on http://localhost:${port}`);
  });
}

startServer();
