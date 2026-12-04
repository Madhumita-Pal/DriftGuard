import {
  Activity,
  AlertOctagon,
  Bell,
  Database,
  FileCode2,
  GitBranch,
  RotateCcw,
  X,
} from 'lucide-react';
import type { BrokerType } from '../types/pipeline';

export type NavTab =
  | 'overview'
  | 'stream'
  | 'schema'
  | 'dlq'
  | 'lakehouse'
  | 'alerts';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  broker: BrokerType;
  onChangeBroker: (broker: BrokerType) => void;
  onReset: () => void;
  dlqPendingCount: number;
  unackedAlertsCount: number;
  activeSchemaVersion: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  broker,
  onChangeBroker,
  onReset,
  dlqPendingCount,
  unackedAlertsCount,
  activeSchemaVersion,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: { id: NavTab; label: string; icon: typeof Activity; count?: number; meta?: string }[] = [
    { id: 'overview', label: 'Pipeline Overview', icon: Activity },
    { id: 'stream', label: 'Stream & Partitions', icon: GitBranch },
    { id: 'schema', label: 'Schema Registry', icon: FileCode2, meta: activeSchemaVersion },
    { id: 'dlq', label: 'Dead-Letter Queue', icon: AlertOctagon, count: dlqPendingCount },
    { id: 'lakehouse', label: 'Lakehouse Tables', icon: Database },
    { id: 'alerts', label: 'Monitoring & Alerts', icon: Bell, count: unackedAlertsCount },
  ];

  const content = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 w-64">
      <div className="flex items-center justify-between h-14 px-5 border-b border-slate-200 shrink-0">
        <span className="font-semibold text-base tracking-tight text-slate-900 whitespace-nowrap">
          DriftGuard
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace sections">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-slate-900 text-white font-medium'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-normal'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.meta && (
                <span
                  className={`font-mono text-xs tabular-nums ml-2 shrink-0 ${
                    isActive ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.meta}
                </span>
              )}
              {typeof item.count === 'number' && item.count > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ml-2 shrink-0 font-semibold ${
                    isActive ? 'text-amber-300' : 'text-amber-700'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50/70">
        <div>
          <span className="block text-xs font-medium text-slate-500 mb-1.5">
            Streaming Broker Layer
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => onChangeBroker('kafka')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                broker === 'kafka'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Apache Kafka
            </button>
            <button
              type="button"
              onClick={() => onChangeBroker('kinesis')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                broker === 'kinesis'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              AWS Kinesis
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onReset}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
          Reset Pipeline State
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
