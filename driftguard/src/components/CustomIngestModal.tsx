import { useState } from 'react';
import { Send, X } from 'lucide-react';
import type { StreamEvent } from '../types/pipeline';

interface CustomIngestModalProps {
  open: boolean;
  onClose: () => void;
  onIngest: (payload: Record<string, unknown>) => Promise<StreamEvent>;
}

const TEMPLATES: { label: string; payload: Record<string, unknown> }[] = [
  {
    label: 'Valid v1.1',
    payload: {
      device_id: 'custom-sensor-01',
      sensor_type: 'HVAC_THERMAL',
      firmware_version: '1.4.2',
      event_ts: new Date().toISOString(),
      temperature_c: 23.8,
      humidity_pct: 47.2,
      battery_pct: 92,
      status_ok: true,
      signal_rssi: -61,
    },
  },
  {
    label: 'New Fields + Coercion',
    payload: {
      device_id: 'turbine-bay-04',
      sensor_type: 'VIBRATION_TEMP',
      firmware_version: '2.6.0-beta',
      event_ts: Math.floor(Date.now() / 1000),
      temperature_c: '56.4',
      battery_pct: 88,
      status_ok: 'true',
      vibration_rms: 0.34,
      rotor_rpm: 1420,
    },
  },
  {
    label: 'Nested + Fahrenheit',
    payload: {
      device_id: 'coldchain-truck-09',
      sensor_type: 'COLD_STORAGE',
      firmware_version: '2.5.0-us',
      ts: Date.now(),
      telemetry: {
        temp_f: 28.4,
        humidity_pct: 33.0,
      },
      status_ok: true,
    },
  },
  {
    label: 'Corrupt (Quarantine)',
    payload: {
      device_id: 'warehouse-dock-07',
      sensor_type: 'AMBIENT_NODE',
      firmware_version: '1.9.9-err',
      event_ts: new Date().toISOString(),
      temperature_c: 'SENSOR_OFFLINE',
      status_ok: false,
    },
  },
];

export function CustomIngestModal({ open, onClose, onIngest }: CustomIngestModalProps) {
  const [jsonText, setJsonText] = useState(JSON.stringify(TEMPLATES[1].payload, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<StreamEvent | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setError('Input must be a JSON object.');
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid JSON syntax.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = await onIngest(parsed);
      setLastResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ingest payload.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Inject Custom IoT Sensor JSON
            </h2>
            <p className="text-xs text-slate-500">
              Test how the pipeline detects schema drift, coerces types, or quarantines invalid payloads
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 mr-1">Load preset:</span>
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  setJsonText(JSON.stringify(tpl.payload, null, 2));
                  setError(null);
                  setLastResult(null);
                }}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <textarea
            rows={11}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            className="w-full p-3 text-xs font-mono bg-slate-950 text-slate-100 rounded-md border border-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          {error && <p className="text-xs text-rose-700">{error}</p>}

          {lastResult && (
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                Pipeline Outcome: {lastResult.outcome.replace(/_/g, ' ')} · Partition {lastResult.partition} · Offset #{lastResult.offset}
              </p>
              {lastResult.drifts.length > 0 && (
                <p className="text-slate-600">
                  Adaptations: {lastResult.drifts.map((d) => `${d.field} (${d.resolution})`).join('; ')}
                </p>
              )}
              {lastResult.errorReason && (
                <p className="text-rose-700">{lastResult.errorReason}</p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Ingesting...' : 'Send to Pipeline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
