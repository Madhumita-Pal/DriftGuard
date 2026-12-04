export type BrokerType = 'kafka' | 'kinesis';

export type DriftPolicy = 'AUTO_EVOLVE' | 'COERCE_AND_DEFAULT' | 'STRICT_QUARANTINE';

export type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'timestamp';

export interface SchemaField {
  name: string;
  type: FieldType;
  required: boolean;
  defaultValue: string | number | boolean | null;
  unit?: string;
  description: string;
}

export interface SchemaVersion {
  version: string;
  createdAt: string;
  changeSummary: string;
  fields: SchemaField[];
  active: boolean;
}

export type DriftKind =
  | 'NEW_FIELD'
  | 'MISSING_FIELD'
  | 'TYPE_MISMATCH'
  | 'UNIT_NORMALIZED'
  | 'NESTED_FLATTENED'
  | 'INVALID_VALUE';

export interface DriftDetail {
  field: string;
  kind: DriftKind;
  expected: string;
  received: string;
  resolution: string;
}

export type EventOutcome = 'VALID' | 'DRIFT_ADAPTED' | 'QUARANTINED';

export interface LakehouseRecord {
  record_id: string;
  device_id: string;
  sensor_type: string;
  firmware_version: string;
  event_ts: string;
  ingest_date: string;
  temperature_c: number | null;
  humidity_pct: number | null;
  battery_pct: number | null;
  status_ok: boolean;
  schema_version: string;
  drift_adapted: boolean;
  adaptation_notes: string;
  extra_attributes: Record<string, unknown>;
  partition_id: number;
  kafka_offset: number;
}

export interface StreamEvent {
  id: string;
  partition: number;
  offset: number;
  broker: BrokerType;
  deviceId: string;
  sensorType: string;
  firmwareVersion: string;
  ingestedAt: string;
  processingMs: number;
  schemaVersionUsed: string;
  outcome: EventOutcome;
  drifts: DriftDetail[];
  rawPayload: Record<string, unknown>;
  normalizedRecord: LakehouseRecord | null;
  errorReason?: string;
}

export interface DlqRecord {
  id: string;
  failedAt: string;
  deviceId: string;
  partition: number;
  offset: number;
  schemaVersionExpected: string;
  errorReason: string;
  drifts: DriftDetail[];
  rawPayload: Record<string, unknown>;
  replayed: boolean;
}

export interface PipelineAlert {
  id: string;
  createdAt: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'SCHEMA_DRIFT' | 'SCHEMA_EVOLUTION' | 'DATA_QUALITY' | 'DLQ_THRESHOLD';
  title: string;
  message: string;
  schemaVersion?: string;
  fieldNames?: string[];
  acknowledged: boolean;
}

export interface PartitionState {
  id: number;
  label: string;
  messageCount: number;
  currentOffset: number;
  consumerLag: number;
  lastDeviceId: string;
  lastUpdatedAt: string;
}

export interface PipelineMetrics {
  totalIngested: number;
  validCount: number;
  driftAdaptedCount: number;
  quarantinedCount: number;
  avgProcessingMs: number;
  throughputPerSec: number;
  activeSchemaVersion: string;
  driftRatePct: number;
}

export interface SimulatorConfig {
  running: boolean;
  intervalMs: number;
  broker: BrokerType;
  driftPolicy: DriftPolicy;
  driftProbability: number;
}

export interface PipelineSnapshot {
  metrics: PipelineMetrics;
  config: SimulatorConfig;
  schemas: SchemaVersion[];
  partitions: PartitionState[];
  recentEvents: StreamEvent[];
  lakehouseRecords: LakehouseRecord[];
  dlqRecords: DlqRecord[];
  alerts: PipelineAlert[];
}

export type DriftScenarioType =
  | 'normal'
  | 'new_fields'
  | 'type_change'
  | 'missing_fields'
  | 'nested_and_fahrenheit'
  | 'corrupt_payload';
