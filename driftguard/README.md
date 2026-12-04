# DriftGuard — Real-Time Ingestion Pipeline with Schema Drift Handling

A full-stack real-time IoT data ingestion and stream-processing workbench built for B.Sc. Data Science / Data Engineering. It simulates continuous sensor telemetry streaming, detects structural schema drift automatically, normalizes and validates JSON payloads without pipeline downtime, quarantines unrecoverable records in a Dead-Letter Queue (DLQ), and stores analytics-ready records in a Lakehouse table.

---

## Problem Statement

IoT platforms ingest continuous streams of JSON sensor readings from distributed devices. Over time, firmware updates and hardware revisions alter payload structures—adding new fields, omitting optional attributes, changing data types, or modifying units and nesting. Traditional fixed-schema pipelines fail or drop data when this **schema drift** occurs. DriftGuard resolves these variations dynamically in real time so downstream analytics continue uninterrupted.

---

## Key Features

- **Real-Time IoT Stream & Broker Simulation:** Supports switching between **Apache Kafka** (partitions) and **AWS Kinesis** (shards) with deterministic `device_id` hash routing, offset tracking, and Server-Sent Events (SSE) live updates.
- **Schema Registry & Versioning:** Maintains versioned telemetry contracts (`v1.0`, `v1.1`, etc.) with field-level types, defaults, version diffs, and manual schema registration.
- **Automated Drift Detection & Handling Policies:**
  - **Coerce & Capture Extra:** Casts compatible mismatched types (e.g., string numbers, Unix epochs), imputes defaults for missing optional fields, and preserves unknown attributes in `extra_attributes`.
  - **Auto-Evolve Minor Version:** Automatically promotes a new minor schema version when new fields appear.
  - **Strict Quarantine:** Rejects any unrecognized field, missing required field, or type mismatch directly to the DLQ.
- **Normalization & Transformation:** Flattens nested `telemetry` objects, converts Fahrenheit (`temp_f`) to Celsius (`temperature_c`), and standardizes timestamps to UTC ISO-8601.
- **Dead-Letter Queue (DLQ) & Replay:** Isolates corrupt payloads with exact error diagnostics, supports inline JSON patching/auto-repair, and replays fixed records back into the pipeline.
- **Lakehouse Table (`silver_iot_telemetry`):** Displays structured records with summary analytics, schema/drift filtering, and one-click **CSV** / **JSONL** export.
- **Monitoring & Alerting:** Generates real-time alerts for schema drift, schema evolution, and data quality failures with acknowledgement controls.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons
- **Backend:** Node.js, Express, Server-Sent Events (SSE), `tsx`

---

## Project Structure

```text
├── server.ts                      # Express API, SSE stream, and Vite dev middleware
├── server/
│   └── pipelineEngine.ts          # Broker partitioning, drift detector, normalizer, DLQ, Lakehouse store
├── src/
│   ├── App.tsx                    # Main workbench shell and live SSE state sync
│   ├── types/pipeline.ts          # Shared TypeScript interfaces
│   └── components/
│       ├── Sidebar.tsx            # Workspace navigation and broker selector
│       ├── OverviewView.tsx       # KPI strip, pipeline flow, drift launcher, payload inspector
│       ├── StreamPartitionsView.tsx # Partition offsets, stream filters, JSON diff viewer
│       ├── SchemaRegistryView.tsx # Versioned schemas, drift policies, schema publisher
│       ├── DeadLetterQueueView.tsx # Quarantine viewer, JSON patch editor, DLQ replay
│       ├── LakehouseView.tsx      # Structured telemetry table and CSV/JSONL export
│       ├── AlertsView.tsx         # Schema drift and data quality alert center
│       └── CustomIngestModal.tsx  # Custom JSON payload injector with presets
└── package.json
```

---

## Getting Started

### Prerequisites
- Node.js `v20+` (tested on `v22`)
- npm

### Installation & Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (Express + Vite on port 3000)
npm run dev
```

Open `http://localhost:3000` in your browser.

### Other Commands

```bash
# Type-check TypeScript
npm run lint

# Build frontend for production
npm run build
```

---

## REST & Streaming API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/state` | Returns the current pipeline snapshot (metrics, schemas, partitions, records, DLQ, alerts) |
| `GET` | `/api/events` | Server-Sent Events (SSE) stream pushing real-time pipeline updates |
| `POST` | `/api/ingest` | Ingests a custom JSON sensor payload into the pipeline |
| `POST` | `/api/scenario` | Triggers a built-in drift scenario (`normal`, `new_fields`, `type_change`, `missing_fields`, `nested_and_fahrenheit`, `corrupt_payload`) |
| `POST` | `/api/config` | Updates stream state, interval, broker (`kafka` / `kinesis`), or drift policy |
| `POST` | `/api/schema/register` | Registers a new schema version in the Schema Registry |
| `POST` | `/api/dlq/:id/replay` | Re-ingests a DLQ record (with optional patched JSON payload) |
| `POST` | `/api/alerts/:id/ack` | Acknowledges a specific alert |
| `POST` | `/api/reset` | Resets pipeline metrics, partitions, schemas, and stores to initial seed state |
