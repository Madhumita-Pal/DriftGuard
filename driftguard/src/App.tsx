import { useCallback, useEffect, useState } from 'react';
import { Code2, Menu, Pause, Play } from 'lucide-react';
import { AlertsView } from './components/AlertsView';
import { CustomIngestModal } from './components/CustomIngestModal';
import { DeadLetterQueueView } from './components/DeadLetterQueueView';
import { LakehouseView } from './components/LakehouseView';
import { OverviewView } from './components/OverviewView';
import { SchemaRegistryView } from './components/SchemaRegistryView';
import { type NavTab, Sidebar } from './components/Sidebar';
import { StreamPartitionsView } from './components/StreamPartitionsView';
import type {
  BrokerType,
  DriftPolicy,
  DriftScenarioType,
  PipelineSnapshot,
  SchemaField,
  StreamEvent,
} from './types/pipeline';

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Pipeline Overview',
  stream: 'Stream & Partitions',
  schema: 'Schema Registry',
  dlq: 'Dead-Letter Queue',
  lakehouse: 'Lakehouse Tables',
  alerts: 'Monitoring & Alerts',
};

export default function App() {
  const [snapshot, setSnapshot] = useState<PipelineSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);

  const loadInitialState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Unable to fetch pipeline state.');
      const data = (await res.json()) as PipelineSnapshot;
      setSnapshot(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed.');
    }
  }, []);

  useEffect(() => {
    loadInitialState();

    const source = new EventSource('/api/events');
    source.addEventListener('snapshot', (event) => {
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as PipelineSnapshot;
        setSnapshot(parsed);
        setError(null);
      } catch {
        // Ignore malformed SSE frame
      }
    });

    return () => {
      source.close();
    };
  }, [loadInitialState]);

  const updateConfig = async (updates: {
    running?: boolean;
    intervalMs?: number;
    broker?: BrokerType;
    driftPolicy?: DriftPolicy;
    driftProbability?: number;
  }) => {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      setSnapshot((await res.json()) as PipelineSnapshot);
    }
  };

  const triggerScenario = async (scenario: DriftScenarioType) => {
    const res = await fetch('/api/scenario', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario }),
    });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: PipelineSnapshot };
      setSnapshot(data.snapshot);
    }
  };

  const ingestCustomPayload = async (
    payload: Record<string, unknown>
  ): Promise<StreamEvent> => {
    const res = await fetch('/api/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'Ingestion request failed.');
    }
    const data = (await res.json()) as { event: StreamEvent; snapshot: PipelineSnapshot };
    setSnapshot(data.snapshot);
    return data.event;
  };

  const registerSchema = async (changeSummary: string, fields: SchemaField[]) => {
    const res = await fetch('/api/schema/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changeSummary, fields }),
    });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: PipelineSnapshot };
      setSnapshot(data.snapshot);
    }
  };

  const replayDlq = async (id: string, patchedPayload?: Record<string, unknown>) => {
    const res = await fetch(`/api/dlq/${encodeURIComponent(id)}/replay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patchedPayload }),
    });
    if (res.ok) {
      const data = (await res.json()) as { snapshot: PipelineSnapshot };
      setSnapshot(data.snapshot);
    }
  };

  const dismissDlq = async (id: string) => {
    const res = await fetch(`/api/dlq/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setSnapshot((await res.json()) as PipelineSnapshot);
    }
  };

  const ackAlert = async (id: string) => {
    const res = await fetch(`/api/alerts/${encodeURIComponent(id)}/ack`, {
      method: 'POST',
    });
    if (res.ok) {
      setSnapshot((await res.json()) as PipelineSnapshot);
    }
  };

  const ackAllAlerts = async () => {
    const res = await fetch('/api/alerts/ack-all', { method: 'POST' });
    if (res.ok) {
      setSnapshot((await res.json()) as PipelineSnapshot);
    }
  };

  const resetPipeline = async () => {
    const res = await fetch('/api/reset', { method: 'POST' });
    if (res.ok) {
      setSnapshot((await res.json()) as PipelineSnapshot);
    }
  };

  if (error && !snapshot) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-lg p-6 text-center">
          <h1 className="text-base font-semibold text-slate-900">Pipeline Unavailable</h1>
          <p className="mt-1.5 text-xs text-slate-600">{error}</p>
          <button
            type="button"
            onClick={loadInitialState}
            className="mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="min-h-screen flex bg-slate-50">
        <div className="hidden lg:block w-64 bg-white border-r border-slate-200" />
        <div className="flex-1 p-6 space-y-6">
          <div className="h-10 w-64 bg-slate-200 rounded animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg" />
            ))}
          </div>
          <div className="h-64 bg-white border border-slate-200 rounded-lg" />
        </div>
      </div>
    );
  }

  const dlqPendingCount = snapshot.dlqRecords.filter((d) => !d.replayed).length;
  const unackedAlertsCount = snapshot.alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        broker={snapshot.config.broker}
        onChangeBroker={(broker) => updateConfig({ broker })}
        onReset={resetPipeline}
        dlqPendingCount={dlqPendingCount}
        unackedAlertsCount={unackedAlertsCount}
        activeSchemaVersion={snapshot.metrics.activeSchemaVersion}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline">Ingestion Workbench</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => updateConfig({ running: !snapshot.config.running })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {snapshot.config.running ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-slate-600" />
                  Pause Stream
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-emerald-600" />
                  Resume Stream
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCustomModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Code2 className="w-3.5 h-3.5" />
              Inject JSON
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              snapshot={snapshot}
              onTriggerScenario={triggerScenario}
              onOpenCustomModal={() => setCustomModalOpen(true)}
              onNavigate={setActiveTab}
              onChangePolicy={(driftPolicy) => updateConfig({ driftPolicy })}
            />
          )}

          {activeTab === 'stream' && (
            <StreamPartitionsView
              snapshot={snapshot}
              onUpdateConfig={(updates) => updateConfig(updates)}
            />
          )}

          {activeTab === 'schema' && (
            <SchemaRegistryView
              snapshot={snapshot}
              onChangePolicy={(driftPolicy) => updateConfig({ driftPolicy })}
              onRegisterSchema={registerSchema}
            />
          )}

          {activeTab === 'dlq' && (
            <DeadLetterQueueView
              snapshot={snapshot}
              onReplay={replayDlq}
              onDismiss={dismissDlq}
            />
          )}

          {activeTab === 'lakehouse' && <LakehouseView snapshot={snapshot} />}

          {activeTab === 'alerts' && (
            <AlertsView
              snapshot={snapshot}
              onAckAlert={ackAlert}
              onAckAll={ackAllAlerts}
            />
          )}
        </main>
      </div>

      <CustomIngestModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onIngest={ingestCustomPayload}
      />
    </div>
  );
}
