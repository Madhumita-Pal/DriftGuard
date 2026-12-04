import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  GitBranch,
  Layers,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  DriftPolicy,
  DriftScenarioType,
  PipelineSnapshot,
  StreamEvent,
} from '../types/pipeline';
import type { NavTab } from './Sidebar';

interface OverviewViewProps {
  snapshot: PipelineSnapshot;
  onTriggerScenario: (scenario: DriftScenarioType) => Promise<void>;
  onOpenCustomModal: () => void;
  onNavigate: (tab: NavTab) => void;
  onChangePolicy: (policy: DriftPolicy) => void;
}

const POLICY_LABELS: Record<DriftPolicy, { label: string; summary: string }> = {
  AUTO_EVOLVE: {
    label: 'Auto-Evolve Schema',
    summary: 'Registers new minor versions when safe unknown fields appear and coerces types.',
  },
  COERCE_AND_DEFAULT: {
    label: 'Coerce & Capture Extra',
    summary: 'Casts mismatched types, imputes defaults, and stores unknown keys in extra_attributes.',
  },
  STRICT_QUARANTINE: {
    label: 'Strict Quarantine',
    summary: 'Routes any missing required field, type mismatch, or new field directly to DLQ.',
  },
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function OverviewView({
  snapshot,
  onTriggerScenario,
  onOpenCustomModal,
  onNavigate,
  onChangePolicy,
}: OverviewViewProps) {
  const [selectedEvent, setSelectedEvent] = useState<StreamEvent | null>(
    snapshot.recentEvents[0] ?? null
  );
  const [busyScenario, setBusyScenario] = useState<DriftScenarioType | null>(null);

  const activeSelected =
    selectedEvent && snapshot.recentEvents.find((e) => e.id === selectedEvent.id)
      ? selectedEvent
      : snapshot.recentEvents[0] ?? null;

  const handleScenario = async (scenario: DriftScenarioType) => {
    setBusyScenario(scenario);
    try {
      await onTriggerScenario(scenario);
    } finally {
      setBusyScenario(null);
    }
  };

  const { metrics, config, partitions, recentEvents } = snapshot;
  const brokerTitle = config.broker === 'kafka' ? 'Apache Kafka' : 'AWS Kinesis';
  const partitionUnit = config.broker === 'kafka' ? 'Partitions' : 'Shards';
  const unackedAlerts = snapshot.alerts.filter((a) => !a.acknowledged).length;
  const activeDlq = snapshot.dlqRecords.filter((d) => !d.replayed).length;

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Pipeline metrics">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Total Streamed Events</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {metrics.totalIngested.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {config.running ? `${metrics.throughputPerSec} msg/s` : 'Stream paused'} · Avg {metrics.avgProcessingMs} ms
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Clean Schema Matches</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {metrics.validCount.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Contract {metrics.activeSchemaVersion} · Zero transformation needed
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Drift Adapted Records</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-700">
            {metrics.driftAdaptedCount.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.driftRatePct}% drift rate · Coerced or normalized
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Quarantined to DLQ</p>
          <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-rose-700">
            {activeDlq.toLocaleString()}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.quarantinedCount} total failed · {unackedAlerts} open alerts
          </p>
        </div>
      </section>

      {/* 4-Stage Pipeline Architecture Flow */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              End-to-End Ingestion Pipeline Flow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Continuous IoT telemetry routing with real-time schema validation and zero-downtime drift handling
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="overview-policy-select" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Drift Policy:
            </label>
            <select
              id="overview-policy-select"
              value={config.driftPolicy}
              onChange={(e) => onChangePolicy(e.target.value as DriftPolicy)}
              className="text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="COERCE_AND_DEFAULT">Coerce & Capture Extra</option>
              <option value="AUTO_EVOLVE">Auto-Evolve Schema</option>
              <option value="STRICT_QUARANTINE">Strict Quarantine</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-4">
          <button
            type="button"
            onClick={onOpenCustomModal}
            className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-slate-50/70 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <Cpu className="w-4 h-4 text-blue-600" />
                Stage 1 · Producers
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">6 IoT Edge Nodes</p>
            <p className="mt-1 text-xs text-slate-500">
              HVAC, Cold-Chain, Turbine, Solar JSON payloads
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stream')}
            className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-slate-50/70 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <GitBranch className="w-4 h-4 text-blue-600" />
                Stage 2 · Streaming Broker
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">{brokerTitle}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {partitions.length} {partitionUnit} · Consistent device_id hashing
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('schema')}
            className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-slate-50/70 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <Layers className="w-4 h-4 text-blue-600" />
                Stage 3 · Drift Engine
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              Schema {metrics.activeSchemaVersion} Active
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {POLICY_LABELS[config.driftPolicy].label}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('lakehouse')}
            className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-slate-50/70 transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                <Database className="w-4 h-4 text-blue-600" />
                Stage 4 · Storage Sinks
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              Lakehouse & DLQ
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {snapshot.lakehouseRecords.length} structured · {activeDlq} quarantined
            </p>
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Active policy behavior: {POLICY_LABELS[config.driftPolicy].summary}
        </p>
      </section>

      {/* Firmware Drift & Payload Simulator Controls */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Simulate Firmware Updates & Schema Drift
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Inject real sensor events to observe schema detection, type coercion, auto-evolution, or DLQ routing
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCustomModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="w-3.5 h-3.5" />
            Inject Custom JSON
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleScenario('normal')}
            className="px-3 py-2.5 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
          >
            <span className="block font-semibold text-slate-900">Normal Telemetry</span>
            <span className="block text-slate-500 mt-0.5">Matches {metrics.activeSchemaVersion}</span>
          </button>

          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleScenario('new_fields')}
            className="px-3 py-2.5 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
          >
            <span className="block font-semibold text-slate-900">New Fields</span>
            <span className="block text-slate-500 mt-0.5">+vibration_rms, amps</span>
          </button>

          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleScenario('type_change')}
            className="px-3 py-2.5 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
          >
            <span className="block font-semibold text-slate-900">Type Change</span>
            <span className="block text-slate-500 mt-0.5">String numeric + epoch</span>
          </button>

          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleScenario('missing_fields')}
            className="px-3 py-2.5 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
          >
            <span className="block font-semibold text-slate-900">Missing Fields</span>
            <span className="block text-slate-500 mt-0.5">Omitted optional keys</span>
          </button>

          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleScenario('nested_and_fahrenheit')}
            className="px-3 py-2.5 text-left text-xs font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors disabled:opacity-50"
          >
            <span className="block font-semibold text-slate-900">Nested + °F Unit</span>
            <span className="block text-slate-500 mt-0.5">Flatten & convert to °C</span>
          </button>

          <button
            type="button"
            disabled={busyScenario !== null}
            onClick={() => handleScenario('corrupt_payload')}
            className="px-3 py-2.5 text-left text-xs font-medium text-rose-800 bg-rose-50/60 hover:bg-rose-50 border border-rose-200 rounded-lg transition-colors disabled:opacity-50"
          >
            <span className="block font-semibold text-rose-900">Corrupt Payload</span>
            <span className="block text-rose-700 mt-0.5">Unrecoverable &rarr; DLQ</span>
          </button>
        </div>
      </section>

      {/* Split Panel: Recent Stream Events + Raw vs Normalized Inspector */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recent Ingestion Events</h2>
            <button
              type="button"
              onClick={() => onNavigate('stream')}
              className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
            >
              View Full Stream
            </button>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Time</th>
                  <th className="py-2.5 px-4">Device</th>
                  <th className="py-2.5 px-4">Partition</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {recentEvents.slice(0, 10).map((evt) => {
                  const isSelected = activeSelected?.id === evt.id;
                  return (
                    <tr
                      key={evt.id}
                      onClick={() => setSelectedEvent(evt)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatTime(evt.ingestedAt)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                        {evt.deviceId}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        P{evt.partition} · #{evt.offset}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {evt.outcome === 'VALID' && (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Valid
                          </span>
                        )}
                        {evt.outcome === 'DRIFT_ADAPTED' && (
                          <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Adapted ({evt.drifts.length})
                          </span>
                        )}
                        {evt.outcome === 'QUARANTINED' && (
                          <span className="inline-flex items-center gap-1.5 text-rose-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            Quarantined
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 text-right whitespace-nowrap">
                        {evt.processingMs} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          {activeSelected ? (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Event Inspector · {activeSelected.deviceId}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Schema {activeSelected.schemaVersionUsed} · Firmware {activeSelected.firmwareVersion} · Offset #{activeSelected.offset}
                  </p>
                </div>
              </div>

              {activeSelected.drifts.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  <p className="text-xs font-medium text-slate-700">
                    Detected Schema Drift & Transformations
                  </p>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {activeSelected.drifts.map((drift, idx) => (
                      <div
                        key={`${drift.field}-${idx}`}
                        className="text-xs p-2.5 rounded-md bg-slate-50 border border-slate-200"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-slate-900">{drift.field}</span>
                          <span className="text-slate-500">{drift.kind.replace(/_/g, ' ')}</span>
                        </div>
                        <p className="text-slate-600 mt-0.5">
                          Expected: <span className="font-mono">{drift.expected}</span> · Received:{' '}
                          <span className="font-mono">{drift.received}</span>
                        </p>
                        <p className="text-slate-800 font-medium mt-0.5">
                          Resolution: {drift.resolution}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeSelected.errorReason && (
                <div className="mt-3 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <div>
                    <p className="font-semibold">Validation Failure</p>
                    <p className="mt-0.5">{activeSelected.errorReason}</p>
                  </div>
                </div>
              )}

              <div className="mt-3 grid grid-cols-1 gap-3 flex-1">
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1">Raw Incoming JSON</p>
                  <pre className="text-xs font-mono bg-slate-950 text-slate-100 p-3 rounded-md overflow-x-auto max-h-40">
                    {JSON.stringify(activeSelected.rawPayload, null, 2)}
                  </pre>
                </div>

                {activeSelected.normalizedRecord && (
                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-1">
                      Normalized Lakehouse Record
                    </p>
                    <pre className="text-xs font-mono bg-slate-50 text-slate-800 border border-slate-200 p-3 rounded-md overflow-x-auto max-h-40">
                      {JSON.stringify(activeSelected.normalizedRecord, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              Select an event from the stream to inspect raw and normalized payloads.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
