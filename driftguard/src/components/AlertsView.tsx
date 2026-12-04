import { useState } from 'react';
import { AlertTriangle, BellOff, CheckCheck, Info, XCircle } from 'lucide-react';
import type { PipelineSnapshot } from '../types/pipeline';

interface AlertsViewProps {
  snapshot: PipelineSnapshot;
  onAckAlert: (id: string) => Promise<void>;
  onAckAll: () => Promise<void>;
}

export function AlertsView({ snapshot, onAckAlert, onAckAll }: AlertsViewProps) {
  const [filter, setFilter] = useState<'open' | 'all'>('open');

  const alerts = snapshot.alerts.filter((a) => (filter === 'open' ? !a.acknowledged : true));
  const openCount = snapshot.alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Schema Drift & Data Quality Alerting
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time notifications triggered by structural drift, schema version promotions, and DLQ quarantine failures
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFilter('open')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === 'open'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Open ({openCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({snapshot.alerts.length})
              </button>
            </div>

            {openCount > 0 && (
              <button
                type="button"
                onClick={onAckAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Acknowledge All
              </button>
            )}
          </div>
        </div>
      </section>

      {alerts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <BellOff className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="mt-3 text-sm font-semibold text-slate-900">
            No {filter === 'open' ? 'open ' : ''}alerts
          </p>
          <p className="mt-1 text-xs text-slate-500">
            All schema drift events and data quality alerts have been reviewed.
          </p>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                alert.acknowledged ? 'opacity-65' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 shrink-0">
                  {alert.severity === 'critical' && (
                    <XCircle className="w-4 h-4 text-rose-600" />
                  )}
                  {alert.severity === 'warning' && (
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  )}
                  {alert.severity === 'info' && (
                    <Info className="w-4 h-4 text-blue-600" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 text-sm">{alert.title}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-slate-600">
                      {alert.category.replace(/_/g, ' ')}
                    </span>
                    {alert.schemaVersion && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600">{alert.schemaVersion}</span>
                      </>
                    )}
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {new Date(alert.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{alert.message}</p>
                </div>
              </div>

              {!alert.acknowledged ? (
                <button
                  type="button"
                  onClick={() => onAckAlert(alert.id)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md whitespace-nowrap shrink-0 self-start"
                >
                  Acknowledge
                </button>
              ) : (
                <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                  Acknowledged
                </span>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
