import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import type {
  DriftPolicy,
  FieldType,
  PipelineSnapshot,
  SchemaField,
} from '../types/pipeline';

interface SchemaRegistryViewProps {
  snapshot: PipelineSnapshot;
  onChangePolicy: (policy: DriftPolicy) => void;
  onRegisterSchema: (changeSummary: string, fields: SchemaField[]) => Promise<void>;
}

export function SchemaRegistryView({
  snapshot,
  onChangePolicy,
  onRegisterSchema,
}: SchemaRegistryViewProps) {
  const [selectedVersion, setSelectedVersion] = useState<string>(
    snapshot.metrics.activeSchemaVersion
  );
  const [showAddForm, setShowAddForm] = useState(false);
  const [newFieldName, setNewFieldName] = useState('');
  const [newFieldType, setNewFieldType] = useState<FieldType>('number');
  const [newFieldUnit, setNewFieldUnit] = useState('');
  const [newFieldDesc, setNewFieldDesc] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const selectedSchema =
    snapshot.schemas.find((s) => s.version === selectedVersion) ??
    snapshot.schemas[snapshot.schemas.length - 1];

  const selectedIdx = snapshot.schemas.findIndex((s) => s.version === selectedSchema.version);
  const previousSchema = selectedIdx > 0 ? snapshot.schemas[selectedIdx - 1] : null;
  const previousFieldNames = new Set(previousSchema?.fields.map((f) => f.name) ?? []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFieldName.trim().toLowerCase().replace(/\s+/g, '_');
    if (!cleaned) {
      setFormError('Enter a valid snake_case field name.');
      return;
    }
    const activeSchema =
      snapshot.schemas.find((s) => s.active) ?? snapshot.schemas[snapshot.schemas.length - 1];
    if (activeSchema.fields.some((f) => f.name === cleaned)) {
      setFormError(`Field "${cleaned}" already exists in ${activeSchema.version}.`);
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const updatedFields: SchemaField[] = [
        ...activeSchema.fields,
        {
          name: cleaned,
          type: newFieldType,
          required: false,
          defaultValue: null,
          unit: newFieldUnit.trim() || undefined,
          description: newFieldDesc.trim() || 'Added via Schema Registry console',
        },
      ];
      await onRegisterSchema(
        changeSummary.trim() || `Added optional ${cleaned} (${newFieldType}) field`,
        updatedFields
      );
      setShowAddForm(false);
      setNewFieldName('');
      setNewFieldUnit('');
      setNewFieldDesc('');
      setChangeSummary('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Drift Policy Controls */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Schema Drift Handling Policy
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose how the ingestion engine resolves unexpected JSON fields, missing optional keys, and type changes
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Register New Schema Version
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4">
          {(
            [
              {
                id: 'COERCE_AND_DEFAULT',
                title: 'Coerce & Capture Extra',
                desc: 'Safely casts mismatched primitives, fills default fallbacks, and captures unknown fields inside extra_attributes without changing the contract.',
              },
              {
                id: 'AUTO_EVOLVE',
                title: 'Auto-Evolve Minor Version',
                desc: 'Automatically promotes a new minor schema version when new fields arrive, keeping downstream Lakehouse schemas continuously up to date.',
              },
              {
                id: 'STRICT_QUARANTINE',
                title: 'Strict Quarantine',
                desc: 'Enforces exact contract compliance. Any unrecognized field, missing required key, or type mismatch is routed immediately to the DLQ.',
              },
            ] as const
          ).map((opt) => {
            const active = snapshot.config.driftPolicy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePolicy(opt.id)}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{opt.title}</span>
                  {active && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {showAddForm && (
          <form
            onSubmit={handleRegister}
            className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-3"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Field Name
              </label>
              <input
                type="text"
                value={newFieldName}
                onChange={(e) => setNewFieldName(e.target.value)}
                placeholder="e.g. pressure_kpa"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Data Type</label>
              <select
                value={newFieldType}
                onChange={(e) => setNewFieldType(e.target.value as FieldType)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="number">number (float)</option>
                <option value="integer">integer</option>
                <option value="string">string</option>
                <option value="boolean">boolean</option>
                <option value="timestamp">timestamp (ISO-8601)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <input
                type="text"
                value={newFieldUnit}
                onChange={(e) => setNewFieldUnit(e.target.value)}
                placeholder="e.g. kPa"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Change Summary
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder="Describe firmware or sensor addition..."
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : 'Publish'}
                </button>
              </div>
            </div>

            {formError && (
              <p className="md:col-span-5 text-xs text-rose-700">{formError}</p>
            )}
          </form>
        )}
      </section>

      {/* Version History & Field Specification Table */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Registered Versions</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {[...snapshot.schemas].reverse().map((schema) => {
              const isSelected = selectedSchema.version === schema.version;
              return (
                <button
                  key={schema.version}
                  type="button"
                  onClick={() => setSelectedVersion(schema.version)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {schema.version}
                    </span>
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      {schema.active ? 'Active' : 'Archived'} · {schema.fields.length} fields
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                    {schema.changeSummary}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Schema Contract · {selectedSchema.version}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedSchema.changeSummary}
              </p>
            </div>
            {previousSchema && (
              <span className="text-xs text-slate-500 whitespace-nowrap">
                Diff vs {previousSchema.version}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Field Name</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Required</th>
                  <th className="py-2.5 px-4">Default</th>
                  <th className="py-2.5 px-4">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {selectedSchema.fields.map((field) => {
                  const isNewlyAdded =
                    previousSchema !== null && !previousFieldNames.has(field.name);
                  return (
                    <tr
                      key={field.name}
                      className={isNewlyAdded ? 'bg-emerald-50/50' : 'hover:bg-slate-50'}
                    >
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                        {field.name}
                        {isNewlyAdded && (
                          <span className="ml-2 text-emerald-700 font-sans font-medium">
                            (New in {selectedSchema.version})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {field.type}
                        {field.unit ? ` (${field.unit})` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                        {field.required ? 'Required' : 'Optional'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                        {field.defaultValue === null ? 'null' : String(field.defaultValue)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{field.description}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
