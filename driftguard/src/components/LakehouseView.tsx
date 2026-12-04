import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { PipelineSnapshot } from '../types/pipeline';

interface LakehouseViewProps {
  snapshot: PipelineSnapshot;
}

export function LakehouseView({ snapshot }: LakehouseViewProps) {
  const [search, setSearch] = useState('');
  const [schemaFilter, setSchemaFilter] = useState<string>('ALL');
  const [adaptationFilter, setAdaptationFilter] = useState<'ALL' | 'EXACT' | 'ADAPTED'>('ALL');

  const records = snapshot.lakehouseRecords;

  const filtered = useMemo(() => {
    return records.filter((rec) => {
      if (schemaFilter !== 'ALL' && rec.schema_version !== schemaFilter) return false;
      if (adaptationFilter === 'EXACT' && rec.drift_adapted) return false;
      if (adaptationFilter === 'ADAPTED' && !rec.drift_adapted) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          rec.device_id.toLowerCase().includes(q) ||
          rec.sensor_type.toLowerCase().includes(q) ||
          rec.adaptation_notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [records, schemaFilter, adaptationFilter, search]);

  const analyticsSummary = useMemo(() => {
    const temps = filtered.map((r) => r.temperature_c).filter((v): v is number => v !== null);
    const hums = filtered.map((r) => r.humidity_pct).filter((v): v is number => v !== null);
    const uniqueDevices = new Set(filtered.map((r) => r.device_id)).size;
    const avgTemp = temps.length ? (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) : '—';
    const avgHum = hums.length ? (hums.reduce((a, b) => a + b, 0) / hums.length).toFixed(1) : '—';
    return { uniqueDevices, avgTemp, avgHum };
  }, [filtered]);

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    const headers = [
      'record_id',
      'ingest_date',
      'event_ts',
      'device_id',
      'sensor_type',
      'firmware_version',
      'temperature_c',
      'humidity_pct',
      'battery_pct',
      'status_ok',
      'schema_version',
      'drift_adapted',
      'adaptation_notes',
      'extra_attributes',
    ];
    const rows = filtered.map((r) =>
      [
        r.record_id,
        r.ingest_date,
        r.event_ts,
        r.device_id,
        r.sensor_type,
        r.firmware_version,
        r.temperature_c ?? '',
        r.humidity_pct ?? '',
        r.battery_pct ?? '',
        r.status_ok,
        r.schema_version,
        r.drift_adapted,
        `"${r.adaptation_notes.replace(/"/g, '""')}"`,
        `"${JSON.stringify(r.extra_attributes).replace(/"/g, '""')}"`,
      ].join(',')
    );
    downloadFile([headers.join(','), ...rows].join('\n'), 'silver_iot_telemetry.csv', 'text/csv');
  };

  const exportJsonl = () => {
    const content = filtered.map((r) => JSON.stringify(r)).join('\n');
    downloadFile(content, 'silver_iot_telemetry.jsonl', 'application/x-ndjson');
  };

  return (
    <div className="space-y-6">
      {/* Lakehouse Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Table: silver_iot_telemetry</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {filtered.length.toLocaleString()} rows
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Active Reporting Devices</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {analyticsSummary.uniqueDevices}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Mean Temperature</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {analyticsSummary.avgTemp} °C
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs font-medium text-slate-500">Mean Relative Humidity</p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900">
            {analyticsSummary.avgHum} %
          </p>
        </div>
      </section>

      {/* Filter & Export Toolbar + Data Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search device or notes..."
                className="w-56 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              value={schemaFilter}
              onChange={(e) => setSchemaFilter(e.target.value)}
              className="text-xs bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-800"
            >
              <option value="ALL">All Schema Versions</option>
              {snapshot.schemas.map((s) => (
                <option key={s.version} value={s.version}>
                  {s.version}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'All Rows' },
                  { id: 'EXACT', label: 'Exact Match' },
                  { id: 'ADAPTED', label: 'Drift Adapted' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAdaptationFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    adaptationFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={exportJsonl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSONL
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Timestamp (UTC)</th>
                <th className="py-2.5 px-4">Device ID</th>
                <th className="py-2.5 px-4 text-right">Temp (°C)</th>
                <th className="py-2.5 px-4 text-right">Humidity (%)</th>
                <th className="py-2.5 px-4 text-right">Battery (%)</th>
                <th className="py-2.5 px-4">Schema</th>
                <th className="py-2.5 px-4">Normalization & Extra Attributes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No Lakehouse records match your current query.
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => {
                  const extraKeys = Object.keys(rec.extra_attributes);
                  return (
                    <tr key={rec.record_id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {rec.event_ts.slice(11, 19)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-900 whitespace-nowrap">
                        {rec.device_id}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-900 text-right whitespace-nowrap">
                        {rec.temperature_c !== null ? rec.temperature_c.toFixed(2) : 'null'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                        {rec.humidity_pct !== null ? rec.humidity_pct.toFixed(1) : 'null'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 text-right whitespace-nowrap">
                        {rec.battery_pct !== null ? rec.battery_pct : 'null'}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {rec.schema_version}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 max-w-md">
                        <span className={rec.drift_adapted ? 'text-amber-800 font-medium' : 'text-slate-500'}>
                          {rec.adaptation_notes}
                        </span>
                        {extraKeys.length > 0 && (
                          <span className="block font-mono text-[11px] text-slate-500 mt-0.5 truncate">
                            extra: {JSON.stringify(rec.extra_attributes)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
