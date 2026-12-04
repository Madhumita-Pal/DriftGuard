import type {
  BrokerType,
  DlqRecord,
  DriftDetail,
  DriftPolicy,
  DriftScenarioType,
  FieldType,
  LakehouseRecord,
  PartitionState,
  PipelineAlert,
  PipelineMetrics,
  PipelineSnapshot,
  SchemaField,
  SchemaVersion,
  SimulatorConfig,
  StreamEvent,
} from '../src/types/pipeline.ts';

type Listener = (snapshot: PipelineSnapshot) => void;

const DEVICES = [
  { id: 'hvac-floor2-01', sensorType: 'HVAC_THERMAL', fw: '1.4.2', baseTemp: 22.4, baseHum: 46.0 },
  { id: 'coldchain-truck-09', sensorType: 'COLD_STORAGE', fw: '1.4.2', baseTemp: -18.2, baseHum: 31.5 },
  { id: 'turbine-bay-04', sensorType: 'VIBRATION_TEMP', fw: '2.0.1', baseTemp: 54.8, baseHum: 28.0 },
  { id: 'solar-inv-12', sensorType: 'INVERTER_NODE', fw: '1.4.2', baseTemp: 37.6, baseHum: 39.2 },
  { id: 'cleanroom-lab-03', sensorType: 'ENV_CHAMBER', fw: '2.1.0', baseTemp: 20.1, baseHum: 44.8 },
  { id: 'warehouse-dock-07', sensorType: 'AMBIENT_NODE', fw: '1.3.9', baseTemp: 16.5, baseHum: 58.4 },
];

const INITIAL_SCHEMA_V1_0: SchemaVersion = {
  version: 'v1.0',
  createdAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
  changeSummary: 'Baseline IoT telemetry contract for multi-site sensor ingestion.',
  active: false,
  fields: [
    { name: 'device_id', type: 'string', required: true, defaultValue: null, description: 'Unique hardware identifier' },
    { name: 'sensor_type', type: 'string', required: true, defaultValue: 'GENERIC_SENSOR', description: 'Device telemetry classification' },
    { name: 'firmware_version', type: 'string', required: false, defaultValue: '1.0.0', description: 'Embedded firmware release tag' },
    { name: 'event_ts', type: 'timestamp', required: true, defaultValue: null, description: 'UTC ISO-8601 observation timestamp' },
    { name: 'temperature_c', type: 'number', required: true, defaultValue: null, unit: '°C', description: 'Normalized ambient or core temperature' },
    { name: 'humidity_pct', type: 'number', required: false, defaultValue: null, unit: '%', description: 'Relative humidity percentage' },
    { name: 'battery_pct', type: 'integer', required: false, defaultValue: 100, unit: '%', description: 'Remaining battery charge' },
    { name: 'status_ok', type: 'boolean', required: false, defaultValue: true, description: 'Self-diagnostic health flag' },
  ],
};

const INITIAL_SCHEMA_V1_1: SchemaVersion = {
  version: 'v1.1',
  createdAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
  changeSummary: 'Added optional signal_rssi field from firmware 1.4.2 rollout.',
  active: true,
  fields: [
    ...INITIAL_SCHEMA_V1_0.fields,
    { name: 'signal_rssi', type: 'integer', required: false, defaultValue: -70, unit: 'dBm', description: 'Wireless gateway signal strength' },
  ],
};

function hashDeviceToPartition(deviceId: string, partitionCount = 3): number {
  let hash = 0;
  for (let i = 0; i < deviceId.length; i++) {
    hash = (hash * 31 + deviceId.charCodeAt(i)) >>> 0;
  }
  return hash % partitionCount;
}

function inferFieldType(value: unknown): FieldType {
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  if (typeof value === 'string') {
    if (!Number.isNaN(Date.parse(value)) && value.includes('T')) return 'timestamp';
    return 'string';
  }
  return 'string';
}

function coerceValue(
  raw: unknown,
  expectedType: FieldType
): { ok: boolean; value: unknown; coerced: boolean; rawType: string } {
  const rawType = raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw;

  if (expectedType === 'string') {
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      return trimmed.length > 0
        ? { ok: true, value: trimmed, coerced: false, rawType }
        : { ok: false, value: null, coerced: false, rawType: 'empty_string' };
    }
    if (typeof raw === 'number' || typeof raw === 'boolean') {
      return { ok: true, value: String(raw), coerced: true, rawType };
    }
    return { ok: false, value: null, coerced: false, rawType };
  }

  if (expectedType === 'number') {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return { ok: true, value: Number(raw.toFixed(2)), coerced: false, rawType };
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
      const parsed = Number(raw.trim());
      if (Number.isFinite(parsed)) {
        return { ok: true, value: Number(parsed.toFixed(2)), coerced: true, rawType };
      }
    }
    return { ok: false, value: null, coerced: false, rawType };
  }

  if (expectedType === 'integer') {
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const rounded = Math.round(raw);
      return { ok: true, value: rounded, coerced: !Number.isInteger(raw), rawType: Number.isInteger(raw) ? 'integer' : 'float' };
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
      const parsed = Number(raw.trim());
      if (Number.isFinite(parsed)) {
        return { ok: true, value: Math.round(parsed), coerced: true, rawType };
      }
    }
    return { ok: false, value: null, coerced: false, rawType };
  }

  if (expectedType === 'boolean') {
    if (typeof raw === 'boolean') {
      return { ok: true, value: raw, coerced: false, rawType };
    }
    if (typeof raw === 'string') {
      const lower = raw.trim().toLowerCase();
      if (['true', '1', 'ok', 'yes'].includes(lower)) return { ok: true, value: true, coerced: true, rawType };
      if (['false', '0', 'no', 'fail'].includes(lower)) return { ok: true, value: false, coerced: true, rawType };
    }
    if (typeof raw === 'number') {
      if (raw === 1) return { ok: true, value: true, coerced: true, rawType };
      if (raw === 0) return { ok: true, value: false, coerced: true, rawType };
    }
    return { ok: false, value: null, coerced: false, rawType };
  }

  if (expectedType === 'timestamp') {
    if (typeof raw === 'string') {
      const ms = Date.parse(raw);
      if (!Number.isNaN(ms)) {
        return { ok: true, value: new Date(ms).toISOString(), coerced: false, rawType };
      }
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const ms = raw < 1e12 ? raw * 1000 : raw;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return { ok: true, value: d.toISOString(), coerced: true, rawType };
      }
    }
    return { ok: false, value: null, coerced: false, rawType };
  }

  return { ok: false, value: null, coerced: false, rawType };
}

export class PipelineEngine {
  private schemas: SchemaVersion[] = [];
  private partitions: PartitionState[] = [];
  private recentEvents: StreamEvent[] = [];
  private lakehouseRecords: LakehouseRecord[] = [];
  private dlqRecords: DlqRecord[] = [];
  private alerts: PipelineAlert[] = [];
  private listeners: Set<Listener> = new Set();
  private seenDriftAlertKeys: Set<string> = new Set();

  private totalIngested = 0;
  private validCount = 0;
  private driftAdaptedCount = 0;
  private quarantinedCount = 0;
  private processingTimes: number[] = [];
  private eventCounter = 1000;
  private alertCounter = 100;
  private timer: ReturnType<typeof setInterval> | null = null;

  private config: SimulatorConfig = {
    running: true,
    intervalMs: 2400,
    broker: 'kafka',
    driftPolicy: 'COERCE_AND_DEFAULT',
    driftProbability: 0.25,
  };

  constructor() {
    this.initializeState();
    this.startSimulator();
  }

  private initializeState() {
    this.schemas = [
      structuredClone(INITIAL_SCHEMA_V1_0),
      structuredClone(INITIAL_SCHEMA_V1_1),
    ];
    this.partitions = [
      { id: 0, label: 'Partition 0', messageCount: 0, currentOffset: 100, consumerLag: 0, lastDeviceId: '—', lastUpdatedAt: new Date().toISOString() },
      { id: 1, label: 'Partition 1', messageCount: 0, currentOffset: 100, consumerLag: 0, lastDeviceId: '—', lastUpdatedAt: new Date().toISOString() },
      { id: 2, label: 'Partition 2', messageCount: 0, currentOffset: 100, consumerLag: 0, lastDeviceId: '—', lastUpdatedAt: new Date().toISOString() },
    ];
    this.recentEvents = [];
    this.lakehouseRecords = [];
    this.dlqRecords = [];
    this.alerts = [];
    this.seenDriftAlertKeys.clear();
    this.totalIngested = 0;
    this.validCount = 0;
    this.driftAdaptedCount = 0;
    this.quarantinedCount = 0;
    this.processingTimes = [];
    this.eventCounter = 1000;
    this.alertCounter = 100;

    // Seed initial realistic history so the workbench has populated data immediately
    const seedScenarios: DriftScenarioType[] = [
      'normal',
      'normal',
      'normal',
      'type_change',
      'normal',
      'missing_fields',
      'nested_and_fahrenheit',
      'normal',
      'corrupt_payload',
      'normal',
    ];
    for (const scenario of seedScenarios) {
      this.ingestPayload(this.generateScenarioPayload(scenario), { silentAlerts: false });
    }
  }

  public reset() {
    this.initializeState();
    this.notify();
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private getActiveSchema(): SchemaVersion {
    return this.schemas.find((s) => s.active) ?? this.schemas[this.schemas.length - 1];
  }

  public getSnapshot(): PipelineSnapshot {
    const activeSchema = this.getActiveSchema();
    const avgProcessingMs =
      this.processingTimes.length > 0
        ? Number((this.processingTimes.reduce((a, b) => a + b, 0) / this.processingTimes.length).toFixed(1))
        : 3.4;
    const driftRatePct =
      this.totalIngested > 0
        ? Number((((this.driftAdaptedCount + this.quarantinedCount) / this.totalIngested) * 100).toFixed(1))
        : 0;
    const throughputPerSec = this.config.running
      ? Number((1000 / this.config.intervalMs).toFixed(2))
      : 0;

    const metrics: PipelineMetrics = {
      totalIngested: this.totalIngested,
      validCount: this.validCount,
      driftAdaptedCount: this.driftAdaptedCount,
      quarantinedCount: this.quarantinedCount,
      avgProcessingMs,
      throughputPerSec,
      activeSchemaVersion: activeSchema.version,
      driftRatePct,
    };

    return {
      metrics,
      config: { ...this.config },
      schemas: this.schemas.map((s) => ({ ...s, fields: s.fields.map((f) => ({ ...f })) })),
      partitions: this.partitions.map((p) => ({
        ...p,
        label: this.config.broker === 'kafka' ? `Partition ${p.id}` : `Shard 00${p.id}`,
      })),
      recentEvents: this.recentEvents.slice(0, 60),
      lakehouseRecords: this.lakehouseRecords.slice(0, 120),
      dlqRecords: this.dlqRecords.slice(0, 50),
      alerts: this.alerts.slice(0, 60),
    };
  }

  public updateConfig(partial: Partial<SimulatorConfig>) {
    const wasRunning = this.config.running;
    const prevInterval = this.config.intervalMs;
    this.config = { ...this.config, ...partial };
    if (this.config.running !== wasRunning || this.config.intervalMs !== prevInterval) {
      this.restartSimulatorTimer();
    }
    this.notify();
  }

  private restartSimulatorTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.config.running) {
      this.startSimulator();
    }
  }

  private startSimulator() {
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (!this.config.running) return;
      const roll = Math.random();
      let scenario: DriftScenarioType = 'normal';
      if (roll < this.config.driftProbability) {
        const sub = Math.random();
        if (sub < 0.25) scenario = 'new_fields';
        else if (sub < 0.5) scenario = 'type_change';
        else if (sub < 0.75) scenario = 'missing_fields';
        else if (sub < 0.9) scenario = 'nested_and_fahrenheit';
        else scenario = 'corrupt_payload';
      }
      this.ingestPayload(this.generateScenarioPayload(scenario));
      this.notify();
    }, this.config.intervalMs);
  }

  public ingestFromApi(payload: Record<string, unknown>): StreamEvent {
    const event = this.ingestPayload(payload);
    this.notify();
    return event;
  }

  public generateScenarioPayload(scenario: DriftScenarioType): Record<string, unknown> {
    const device = DEVICES[Math.floor(Math.random() * DEVICES.length)];
    const tempJitter = Number(((Math.random() - 0.5) * 3.2).toFixed(2));
    const humJitter = Number(((Math.random() - 0.5) * 5.0).toFixed(1));
    const nowIso = new Date().toISOString();

    const base: Record<string, unknown> = {
      device_id: device.id,
      sensor_type: device.sensorType,
      firmware_version: device.fw,
      event_ts: nowIso,
      temperature_c: Number((device.baseTemp + tempJitter).toFixed(2)),
      humidity_pct: Number((device.baseHum + humJitter).toFixed(1)),
      battery_pct: Math.floor(65 + Math.random() * 34),
      status_ok: true,
      signal_rssi: -Math.floor(52 + Math.random() * 28),
    };

    switch (scenario) {
      case 'normal':
        return base;

      case 'new_fields':
        return {
          ...base,
          firmware_version: '2.4.0-rc1',
          vibration_rms: Number((0.18 + Math.random() * 0.45).toFixed(3)),
          compressor_amps: Number((3.4 + Math.random() * 1.9).toFixed(2)),
          edge_region: 'ap-south-1',
        };

      case 'type_change':
        return {
          ...base,
          firmware_version: '2.2.0',
          temperature_c: String(base.temperature_c),
          battery_pct: `${base.battery_pct}.0`,
          status_ok: 'true',
          event_ts: Math.floor(Date.now() / 1000),
        };

      case 'missing_fields': {
        const clone: Record<string, unknown> = { ...base, firmware_version: '2.3.1-lite' };
        delete clone.humidity_pct;
        delete clone.battery_pct;
        delete clone.signal_rssi;
        return clone;
      }

      case 'nested_and_fahrenheit':
        return {
          device_id: device.id,
          sensor_type: device.sensorType,
          firmware_version: '2.5.0-us',
          ts: Date.now(),
          telemetry: {
            temp_f: Number(((device.baseTemp + tempJitter) * 1.8 + 32).toFixed(1)),
            humidity_pct: base.humidity_pct,
          },
          battery_pct: base.battery_pct,
          status_ok: true,
        };

      case 'corrupt_payload':
        return {
          device_id: device.id,
          sensor_type: device.sensorType,
          firmware_version: '1.9.9-err',
          event_ts: nowIso,
          temperature_c: 'ERR_SENSOR_TIMEOUT',
          humidity_pct: 48.2,
          battery_pct: 'LOW_VOLT',
          status_ok: false,
        };
    }
  }

  public triggerScenario(scenario: DriftScenarioType): StreamEvent {
    const payload = this.generateScenarioPayload(scenario);
    const event = this.ingestPayload(payload);
    this.notify();
    return event;
  }

  public registerManualSchema(changeSummary: string, fields: SchemaField[]): SchemaVersion {
    const prev = this.getActiveSchema();
    const nextMinor = this.incrementSchemaVersion(prev.version);
    this.schemas = this.schemas.map((s) => ({ ...s, active: false }));
    const nextSchema: SchemaVersion = {
      version: nextMinor,
      createdAt: new Date().toISOString(),
      changeSummary: changeSummary.trim() || `Manual schema registration (${nextMinor})`,
      fields,
      active: true,
    };
    this.schemas.push(nextSchema);
    this.addAlert({
      severity: 'info',
      category: 'SCHEMA_EVOLUTION',
      title: `Registered schema ${nextMinor}`,
      message: nextSchema.changeSummary,
      schemaVersion: nextMinor,
      fieldNames: fields.map((f) => f.name),
    });
    this.notify();
    return nextSchema;
  }

  private incrementSchemaVersion(version: string): string {
    const match = /^v(\d+)\.(\d+)$/.exec(version);
    if (!match) return `v1.${this.schemas.length}`;
    const major = Number(match[1]);
    const minor = Number(match[2]) + 1;
    return `v${major}.${minor}`;
  }

  private addAlert(params: Omit<PipelineAlert, 'id' | 'createdAt' | 'acknowledged'>) {
    this.alertCounter += 1;
    const alert: PipelineAlert = {
      id: `alt-${this.alertCounter}`,
      createdAt: new Date().toISOString(),
      acknowledged: false,
      ...params,
    };
    this.alerts.unshift(alert);
    if (this.alerts.length > 80) {
      this.alerts.length = 80;
    }
  }

  public acknowledgeAlert(id: string) {
    this.alerts = this.alerts.map((a) => (a.id === id ? { ...a, acknowledged: true } : a));
    this.notify();
  }

  public acknowledgeAllAlerts() {
    this.alerts = this.alerts.map((a) => ({ ...a, acknowledged: true }));
    this.notify();
  }

  public replayDlqRecord(id: string, patchedPayload?: Record<string, unknown>): StreamEvent | null {
    const target = this.dlqRecords.find((d) => d.id === id);
    if (!target) return null;
    const payloadToIngest = patchedPayload ?? target.rawPayload;
    const result = this.ingestPayload(payloadToIngest);
    if (result.outcome !== 'QUARANTINED') {
      this.dlqRecords = this.dlqRecords.map((d) => (d.id === id ? { ...d, replayed: true } : d));
    }
    this.notify();
    return result;
  }

  public dismissDlqRecord(id: string) {
    this.dlqRecords = this.dlqRecords.filter((d) => d.id !== id);
    this.notify();
  }

  public ingestPayload(
    rawPayload: Record<string, unknown>,
    options?: { silentAlerts?: boolean }
  ): StreamEvent {
    const startedAt = performance.now();
    this.eventCounter += 1;
    this.totalIngested += 1;

    const activeSchema = this.getActiveSchema();
    const policy = this.config.driftPolicy;
    const rawClone = structuredClone(rawPayload);
    const drifts: DriftDetail[] = [];

    // 1. Pre-normalize / flatten nested telemetry & convert Fahrenheit / epoch timestamps
    const working: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(rawClone)) {
      if (key === 'telemetry' && val && typeof val === 'object' && !Array.isArray(val)) {
        const nested = val as Record<string, unknown>;
        for (const [nKey, nVal] of Object.entries(nested)) {
          working[nKey] = nVal;
          drifts.push({
            field: `telemetry.${nKey}`,
            kind: 'NESTED_FLATTENED',
            expected: `Top-level field ${nKey}`,
            received: `Nested under telemetry.${nKey}`,
            resolution: `Flattened to top-level key`,
          });
        }
      } else {
        working[key] = val;
      }
    }

    if (working.temp_f !== undefined && working.temperature_c === undefined) {
      const fNum = Number(working.temp_f);
      if (Number.isFinite(fNum)) {
        const celsius = Number((((fNum - 32) * 5) / 9).toFixed(2));
        working.temperature_c = celsius;
        delete working.temp_f;
        drifts.push({
          field: 'temperature_c',
          kind: 'UNIT_NORMALIZED',
          expected: 'temperature_c (°C)',
          received: `temp_f (${fNum} °F)`,
          resolution: `Converted °F to ${celsius} °C`,
        });
      }
    }

    if (working.ts !== undefined && working.event_ts === undefined) {
      working.event_ts = working.ts;
      delete working.ts;
      drifts.push({
        field: 'event_ts',
        kind: 'UNIT_NORMALIZED',
        expected: 'event_ts (ISO-8601)',
        received: 'ts (epoch)',
        resolution: 'Mapped ts -> event_ts',
      });
    }

    // 2. Partition routing (consistent hashing on device_id)
    const rawDeviceId = typeof working.device_id === 'string' && working.device_id.trim()
      ? working.device_id.trim()
      : 'unknown-device';
    const partitionId = hashDeviceToPartition(rawDeviceId, this.partitions.length);
    const partition = this.partitions[partitionId];
    partition.currentOffset += 1;
    partition.messageCount += 1;
    partition.lastDeviceId = rawDeviceId;
    partition.lastUpdatedAt = new Date().toISOString();

    // 3. Validate known fields against active schema
    const schemaFieldMap = new Map(activeSchema.fields.map((f) => [f.name, f]));
    const validatedValues: Record<string, unknown> = {};
    let fatalError: string | null = null;

    for (const field of activeSchema.fields) {
      const hasValue = working[field.name] !== undefined && working[field.name] !== null;

      if (!hasValue) {
        if (field.required && field.defaultValue === null) {
          fatalError = `Missing required field "${field.name}" with no fallback default.`;
          drifts.push({
            field: field.name,
            kind: 'MISSING_FIELD',
            expected: `${field.type} (required)`,
            received: 'missing',
            resolution: 'Quarantined to DLQ',
          });
        } else if (policy === 'STRICT_QUARANTINE' && field.required) {
          fatalError = `Strict policy rejected missing required field "${field.name}".`;
          drifts.push({
            field: field.name,
            kind: 'MISSING_FIELD',
            expected: `${field.type} (required)`,
            received: 'missing',
            resolution: 'Quarantined (Strict Policy)',
          });
        } else {
          validatedValues[field.name] = field.defaultValue;
          drifts.push({
            field: field.name,
            kind: 'MISSING_FIELD',
            expected: field.type,
            received: 'missing',
            resolution: `Imputed default (${String(field.defaultValue)})`,
          });
        }
        continue;
      }

      const coerced = coerceValue(working[field.name], field.type);
      if (!coerced.ok) {
        fatalError = `Field "${field.name}" failed ${field.type} validation (received ${coerced.rawType}: ${JSON.stringify(working[field.name])}).`;
        drifts.push({
          field: field.name,
          kind: 'INVALID_VALUE',
          expected: field.type,
          received: `${coerced.rawType} (${String(working[field.name])})`,
          resolution: 'Quarantined to DLQ',
        });
      } else if (coerced.coerced) {
        if (policy === 'STRICT_QUARANTINE') {
          fatalError = `Strict policy rejected type mismatch on "${field.name}" (expected ${field.type}, got ${coerced.rawType}).`;
          drifts.push({
            field: field.name,
            kind: 'TYPE_MISMATCH',
            expected: field.type,
            received: coerced.rawType,
            resolution: 'Quarantined (Strict Policy)',
          });
        } else {
          validatedValues[field.name] = coerced.value;
          drifts.push({
            field: field.name,
            kind: 'TYPE_MISMATCH',
            expected: field.type,
            received: coerced.rawType,
            resolution: `Coerced to ${field.type} (${String(coerced.value)})`,
          });
        }
      } else {
        validatedValues[field.name] = coerced.value;
      }
    }

    // 4. Detect unknown / newly introduced fields
    const extraAttributes: Record<string, unknown> = {};
    const newFieldsToEvolve: SchemaField[] = [];

    for (const [key, val] of Object.entries(working)) {
      if (!schemaFieldMap.has(key)) {
        extraAttributes[key] = val;
        if (policy === 'STRICT_QUARANTINE') {
          if (!fatalError) {
            fatalError = `Strict policy rejected unrecognized field "${key}".`;
          }
          drifts.push({
            field: key,
            kind: 'NEW_FIELD',
            expected: 'not in schema',
            received: `${inferFieldType(val)} (${String(val)})`,
            resolution: 'Quarantined (Strict Policy)',
          });
        } else if (policy === 'AUTO_EVOLVE') {
          const inferredType = inferFieldType(val);
          newFieldsToEvolve.push({
            name: key,
            type: inferredType,
            required: false,
            defaultValue: null,
            description: `Auto-discovered field from ${rawDeviceId}`,
          });
          drifts.push({
            field: key,
            kind: 'NEW_FIELD',
            expected: 'not in schema',
            received: `${inferredType} (${String(val)})`,
            resolution: 'Evolved schema & stored column',
          });
        } else {
          drifts.push({
            field: key,
            kind: 'NEW_FIELD',
            expected: 'not in schema',
            received: `${inferFieldType(val)} (${String(val)})`,
            resolution: 'Captured in extra_attributes JSONB',
          });
        }
      }
    }

    // 5. Auto-evolve schema if enabled and non-fatal new fields discovered
    let schemaVersionUsed = activeSchema.version;
    if (!fatalError && policy === 'AUTO_EVOLVE' && newFieldsToEvolve.length > 0) {
      const nextVersion = this.incrementSchemaVersion(activeSchema.version);
      this.schemas = this.schemas.map((s) => ({ ...s, active: false }));
      const evolvedSchema: SchemaVersion = {
        version: nextVersion,
        createdAt: new Date().toISOString(),
        changeSummary: `Auto-evolved from ${activeSchema.version}: added ${newFieldsToEvolve.map((f) => f.name).join(', ')}.`,
        fields: [...activeSchema.fields, ...newFieldsToEvolve],
        active: true,
      };
      this.schemas.push(evolvedSchema);
      schemaVersionUsed = nextVersion;

      if (!options?.silentAlerts) {
        this.addAlert({
          severity: 'info',
          category: 'SCHEMA_EVOLUTION',
          title: `Schema evolved to ${nextVersion}`,
          message: `Added ${newFieldsToEvolve.length} new field(s): ${newFieldsToEvolve.map((f) => `${f.name} (${f.type})`).join(', ')}.`,
          schemaVersion: nextVersion,
          fieldNames: newFieldsToEvolve.map((f) => f.name),
        });
      }
    }

    const processingMs = Number(Math.max(1.2, performance.now() - startedAt + 1.8 + Math.random() * 2.1).toFixed(1));
    this.processingTimes.push(processingMs);
    if (this.processingTimes.length > 50) this.processingTimes.shift();

    const ingestedAt = new Date().toISOString();
    const sensorType = String(validatedValues.sensor_type ?? working.sensor_type ?? 'UNKNOWN');
    const firmwareVersion = String(validatedValues.firmware_version ?? working.firmware_version ?? 'unknown');

    // 6. Quarantine to DLQ or write structured record to Lakehouse
    if (fatalError) {
      this.quarantinedCount += 1;
      const dlqItem: DlqRecord = {
        id: `dlq-${this.eventCounter}`,
        failedAt: ingestedAt,
        deviceId: rawDeviceId,
        partition: partitionId,
        offset: partition.currentOffset,
        schemaVersionExpected: activeSchema.version,
        errorReason: fatalError,
        drifts,
        rawPayload: rawClone,
        replayed: false,
      };
      this.dlqRecords.unshift(dlqItem);
      if (this.dlqRecords.length > 100) this.dlqRecords.length = 100;

      const event: StreamEvent = {
        id: `evt-${this.eventCounter}`,
        partition: partitionId,
        offset: partition.currentOffset,
        broker: this.config.broker,
        deviceId: rawDeviceId,
        sensorType,
        firmwareVersion,
        ingestedAt,
        processingMs,
        schemaVersionUsed,
        outcome: 'QUARANTINED',
        drifts,
        rawPayload: rawClone,
        normalizedRecord: null,
        errorReason: fatalError,
      };
      this.recentEvents.unshift(event);
      if (this.recentEvents.length > 100) this.recentEvents.length = 100;

      if (!options?.silentAlerts) {
        this.addAlert({
          severity: 'critical',
          category: 'DATA_QUALITY',
          title: `Payload quarantined from ${rawDeviceId}`,
          message: fatalError,
          schemaVersion: activeSchema.version,
          fieldNames: drifts.map((d) => d.field),
        });
      }

      return event;
    }

    const isAdapted = drifts.length > 0;
    if (isAdapted) {
      this.driftAdaptedCount += 1;
      if (!options?.silentAlerts) {
        const sig = drifts.map((d) => `${d.kind}:${d.field}`).sort().join('|');
        if (!this.seenDriftAlertKeys.has(sig) || this.alerts.length < 4) {
          this.seenDriftAlertKeys.add(sig);
          this.addAlert({
            severity: 'warning',
            category: 'SCHEMA_DRIFT',
            title: `Schema drift handled (${drifts.length} adaptation${drifts.length > 1 ? 's' : ''})`,
            message: `${rawDeviceId} (FW ${firmwareVersion}): ${drifts.map((d) => `${d.field} — ${d.resolution}`).join('; ')}.`,
            schemaVersion: schemaVersionUsed,
            fieldNames: drifts.map((d) => d.field),
          });
        }
      }
    } else {
      this.validCount += 1;
    }

    const eventTs = String(validatedValues.event_ts ?? ingestedAt);
    const lakehouseRecord: LakehouseRecord = {
      record_id: `rec-${this.eventCounter}`,
      device_id: rawDeviceId,
      sensor_type: sensorType,
      firmware_version: firmwareVersion,
      event_ts: eventTs,
      ingest_date: ingestedAt.slice(0, 10),
      temperature_c: typeof validatedValues.temperature_c === 'number' ? validatedValues.temperature_c : null,
      humidity_pct: typeof validatedValues.humidity_pct === 'number' ? validatedValues.humidity_pct : null,
      battery_pct: typeof validatedValues.battery_pct === 'number' ? validatedValues.battery_pct : null,
      status_ok: Boolean(validatedValues.status_ok),
      schema_version: schemaVersionUsed,
      drift_adapted: isAdapted,
      adaptation_notes: isAdapted ? drifts.map((d) => d.resolution).join(' · ') : 'Exact schema match',
      extra_attributes: extraAttributes,
      partition_id: partitionId,
      kafka_offset: partition.currentOffset,
    };

    this.lakehouseRecords.unshift(lakehouseRecord);
    if (this.lakehouseRecords.length > 200) this.lakehouseRecords.length = 200;

    const event: StreamEvent = {
      id: `evt-${this.eventCounter}`,
      partition: partitionId,
      offset: partition.currentOffset,
      broker: this.config.broker,
      deviceId: rawDeviceId,
      sensorType,
      firmwareVersion,
      ingestedAt,
      processingMs,
      schemaVersionUsed,
      outcome: isAdapted ? 'DRIFT_ADAPTED' : 'VALID',
      drifts,
      rawPayload: rawClone,
      normalizedRecord: lakehouseRecord,
    };

    this.recentEvents.unshift(event);
    if (this.recentEvents.length > 100) this.recentEvents.length = 100;

    return event;
  }
}
