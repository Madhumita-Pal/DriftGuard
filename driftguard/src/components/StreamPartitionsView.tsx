import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  XCircle,
} from 'lucide-react';
import type { EventOutcome, PipelineSnapshot, StreamEvent } from '../types/pipeline';

interface StreamPartitionsViewProps {
  snapshot: PipelineSnapshot;
  onUpdateConfig: (updates: { intervalMs?: number; driftProbability?: number }) => void;
}

export function StreamPartitionsView({
  snapshot,
  onUpdateConfig,
}: StreamPartitionsViewProps) {
  const [filterOutcome, setFilterOutcome] = useState<'ALL' | EventOutcome>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    snapshot.recentEvents[0]?.id ?? null
  );

  const filteredEvents = useMemo(() => {
    return snapshot.recentEvents.filter((evt) => {
      if (filterOutcome !== 'ALL' && evt.outcome !== filterOutcome) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          evt.deviceId.toLowerCase().includes(q) ||
          evt.sensorType.toLowerCase().includes(q) ||
          evt.firmwareVersion.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [snapshot.recentEvents, filterOutcome, searchTerm]);

  const activeEvent: StreamEvent | null =
    filteredEvents.find((e) => e.id === selectedId) ?? filteredEvents[0] ?? null;

  const totalPartitionMsgs = snapshot.partitions.reduce((sum, p) => sum + p.messageCount, 0) || 1;
  const brokerName = snapshot.config.broker === 'kafka' ? 'Apache Kafka Topic: iot-telemetry-raw' : 'AWS Kinesis Stream: iot-telemetry-raw';

  return (
    <div className="space-y-6">
      {/* Broker Partition Distribution */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{brokerName}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Events are deterministically routed across 3 partitions by hashing device_id to preserve per-device ordering
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="whitespace-nowrap">Ingest Rate:</span>
              <select
                value={snapshot.config.intervalMs}
                onChange={(e) => onUpdateConfig({ intervalMs: Number(e.target.value) })}
                className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono text-slate-900"
              >
                <option value={1000}>1.0s (Fast)</option>
                <option value={2400}>2.4s (Standard)</option>
                <option value={4500}>4.5s (Slow)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="whitespace-nowrap">Drift Rate:</span>
              <select
                value={snapshot.config.driftProbability}
                onChange={(e) => onUpdateConfig({ driftProbability: Number(e.target.value) })}
                className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono text-slate-900"
              >
                <option value={0.1}>10% Drift</option>
                <option value={0.25}>25% Drift</option>
                <option value={0.5}>50% Drift</option>
              </select>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
          {snapshot.partitions.map((p) => {
            const sharePct = Math.round((p.messageCount / totalPartitionMsgs) * 100);
            return (
              <div
                key={p.id}
                className="p-4 rounded-lg border border-slate-200 bg-slate-50/60"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">{p.label}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    Offset #{p.currentOffset}
                  </span>
                </div>
                <div className="mt-3 w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-300"
                    style={{ width: `${sharePct}%` }}
                  />
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>{p.messageCount} messages ({sharePct}%)</span>
                  <span>Lag: {p.consumerLag}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 font-mono truncate">
                  Last key: {p.lastDeviceId}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Filterable Stream Table & Inspector */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'VALID', label: 'Valid' },
                  { id: 'DRIFT_ADAPTED', label: 'Adapted' },
                  { id: 'QUARANTINED', label: 'Quarantined' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterOutcome(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filterOutcome === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter by device or firmware..."
                className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Offset</th>
                  <th className="py-2.5 px-4">Device ID</th>
                  <th className="py-2.5 px-4">Firmware</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4">Schema</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No stream events match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((evt) => {
                    const isSelected = activeEvent?.id === evt.id;
                    return (
                      <tr
                        key={evt.id}
                        onClick={() => setSelectedId(evt.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          P{evt.partition} · #{evt.offset}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                          {evt.deviceId}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {evt.firmwareVersion}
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
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {evt.schemaVersionUsed}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          {activeEvent ? (
            <>
              <div className="pb-3 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900">
                  Payload Transformation Detail
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {activeEvent.deviceId} · Partition {activeEvent.partition} · Offset #{activeEvent.offset} · {activeEvent.processingMs} ms
                </p>
              </div>

              <div className="mt-3 space-y-3 flex-1 overflow-y-auto">
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1">
                    Incoming Broker Message (JSON)
                  </p>
                  <pre className="text-xs font-mono bg-slate-950 text-slate-100 p-3 rounded-md overflow-x-auto">
                    {JSON.stringify(activeEvent.rawPayload, null, 2)}
                  </pre>
                </div>

                {activeEvent.drifts.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-1">
                      Field-Level Drift Rules Applied
                    </p>
                    <div className="space-y-1.5">
                      {activeEvent.drifts.map((d, i) => (
                        <div
                          key={`${d.field}-${i}`}
                          className="p-2.5 rounded-md border border-slate-200 bg-slate-50 text-xs"
                        >
                          <span className="font-mono font-semibold text-slate-900">{d.field}</span>
                          <span className="text-slate-500"> · {d.kind.replace(/_/g, ' ')}</span>
                          <p className="text-slate-700 mt-0.5">{d.resolution}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeEvent.normalizedRecord ? (
                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-1">
                      Structured Lakehouse Output
                    </p>
                    <pre className="text-xs font-mono bg-slate-50 text-slate-800 border border-slate-200 p-3 rounded-md overflow-x-auto">
                      {JSON.stringify(activeEvent.normalizedRecord, null, 2)}
                    </pre>
                  </div>
                ) : (
                  <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    <p className="font-semibold">Quarantined Reason</p>
                    <p className="mt-1">{activeEvent.errorReason}</p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              Select a stream message to inspect its schema validation and transformation trace.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
