import { useEffect, useState } from 'react';
import { CheckCircle2, Play, Trash2, Wand2 } from 'lucide-react';
import type { DlqRecord, PipelineSnapshot } from '../types/pipeline';

interface DeadLetterQueueViewProps {
  snapshot: PipelineSnapshot;
  onReplay: (id: string, patchedPayload?: Record<string, unknown>) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
}

export function DeadLetterQueueView({
  snapshot,
  onReplay,
  onDismiss,
}: DeadLetterQueueViewProps) {
  const [filter, setFilter] = useState<'pending' | 'replayed' | 'all'>('pending');
  const [selectedId, setSelectedId] = useState<string | null>(
    snapshot.dlqRecords[0]?.id ?? null
  );
  const [jsonDraft, setJsonDraft] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [replaying, setReplaying] = useState(false);

  const visibleRecords = snapshot.dlqRecords.filter((r) => {
    if (filter === 'pending') return !r.replayed;
    if (filter === 'replayed') return r.replayed;
    return true;
  });

  const activeRecord: DlqRecord | null =
    visibleRecords.find((r) => r.id === selectedId) ?? visibleRecords[0] ?? null;

  useEffect(() => {
    if (activeRecord) {
      setJsonDraft(JSON.stringify(activeRecord.rawPayload, null, 2));
      setParseError(null);
    } else {
      setJsonDraft('');
    }
  }, [activeRecord?.id]);

  const handleAutoRepair = () => {
    if (!activeRecord) return;
    try {
      const parsed = JSON.parse(jsonDraft) as Record<string, unknown>;
      if (typeof parsed.temperature_c === 'string' && Number.isNaN(Number(parsed.temperature_c))) {
        parsed.temperature_c = 22.5;
      }
      if (typeof parsed.battery_pct === 'string' && Number.isNaN(Number(parsed.battery_pct))) {
        parsed.battery_pct = 84;
      }
      if (!parsed.device_id) {
        parsed.device_id = 'recovered-node-01';
      }
      if (!parsed.event_ts) {
        parsed.event_ts = new Date().toISOString();
      }
      setJsonDraft(JSON.stringify(parsed, null, 2));
      setParseError(null);
    } catch {
      setParseError('Current JSON contains syntax errors and cannot be auto-repaired.');
    }
  };

  const handleReplay = async () => {
    if (!activeRecord) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonDraft);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setParseError('Payload must be a JSON object.');
        return;
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
      return;
    }

    setReplaying(true);
    setParseError(null);
    try {
      await onReplay(activeRecord.id, parsed);
    } finally {
      setReplaying(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Dead-Letter Queue (DLQ) Quarantine & Recovery
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unrecoverable payloads are isolated here without interrupting live stream ingestion. Patch fields and replay into the pipeline.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'pending', label: 'Pending' },
                { id: 'replayed', label: 'Replayed' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {visibleRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            No {filter === 'all' ? '' : filter} records in the Dead-Letter Queue
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            All incoming sensor payloads are currently passing validation or adapting cleanly. Trigger a corrupt payload from Pipeline Overview to test DLQ quarantine.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Device</th>
                    <th className="py-2.5 px-4">Failure Reason</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {visibleRecords.map((rec) => {
                    const isSelected = activeRecord?.id === rec.id;
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => setSelectedId(rec.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap align-top">
                          <div>{rec.deviceId}</div>
                          <div className="text-slate-400 mt-0.5 tabular-nums">
                            P{rec.partition} · #{rec.offset}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 align-top">
                          {rec.errorReason}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap align-top font-medium">
                          {rec.replayed ? (
                            <span className="text-emerald-700">Replayed</span>
                          ) : (
                            <span className="text-rose-700">Quarantined</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            {activeRecord && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Patch & Replay · {activeRecord.deviceId}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Expected schema {activeRecord.schemaVersionExpected} · Failed at{' '}
                      {new Date(activeRecord.failedAt).toLocaleTimeString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismiss(activeRecord.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 border border-slate-200 rounded-md whitespace-nowrap self-start"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Dismiss
                  </button>
                </div>

                <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <p className="font-semibold">Validation Error</p>
                  <p className="mt-0.5">{activeRecord.errorReason}</p>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="dlq-json-editor"
                      className="text-xs font-medium text-slate-700"
                    >
                      Editable JSON Payload
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoRepair}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Auto-Fix Corrupt Values
                    </button>
                  </div>
                  <textarea
                    id="dlq-json-editor"
                    rows={11}
                    value={jsonDraft}
                    onChange={(e) => setJsonDraft(e.target.value)}
                    className="w-full p-3 text-xs font-mono bg-slate-950 text-slate-100 rounded-md border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {parseError && (
                    <p className="mt-1.5 text-xs text-rose-700">{parseError}</p>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={replaying}
                    onClick={handleReplay}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {replaying ? 'Re-ingesting...' : 'Patch & Re-ingest'}
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
