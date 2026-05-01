# SmartPM MCP Tool

Production-ready SmartPM MCP server for OpenClaw agents, SmartPM stress tests, and future VP agents.

## What it exposes

- `getProjects`
- `getRisks`
- `getSchedules`
- `getBaselines`
- `getProjectHealth`
- `getScheduleCompression`
- `getSchedulePerformanceIndex`
- `getPortfolioSummary`
- `smartpmGet` for read-only fallback paths under `/public/`

Every tool returns structured JSON with `ok`, `source`, `path` or summary metadata, and either `data` or normalized `error` details.

## Environment

Create `tools/smartpm-mcp/.env` or export variables before launching:

```bash
SMARTPM_API_KEY="your-key"
SMARTPM_COMPANY_ID="optional-default-company-id"
SMARTPM_BASE_URL="https://live.smartpmtech.com"
SMARTPM_TIMEOUT_MS="8000"
SMARTPM_MAX_RETRIES="3"
SMARTPM_MIN_INTERVAL_MS="250"
```

`SMARTPM_API_KEY` is required. `SMARTPM_COMPANY_ID` is optional if each tool call provides `companyId`.

## Install

```bash
cd tools/smartpm-mcp
npm install
```

## Run as an MCP server

```bash
cd tools/smartpm-mcp
SMARTPM_API_KEY="..." SMARTPM_COMPANY_ID="..." npm start
```

OpenClaw should launch this command over stdio.

## Example client

List available tools:

```bash
cd tools/smartpm-mcp
SMARTPM_API_KEY="..." npm run client
```

Call a tool:

```bash
cd tools/smartpm-mcp
SMARTPM_API_KEY="..." SMARTPM_COMPANY_ID="..." \
  node smartpm-mcp-client.mjs call getProjects '{"limit":10}'
```

Project scenario calls:

```bash
node smartpm-mcp-client.mjs call getProjectHealth \
  '{"projectId":"PROJECT_ID","scenarioId":"SCENARIO_ID"}'
```

Portfolio summary with selected scenario health:

```bash
node smartpm-mcp-client.mjs call getPortfolioSummary \
  '{"limit":25,"projectScenarioPairs":[{"projectId":"PROJECT_ID","scenarioId":"SCENARIO_ID"}]}'
```

## OpenClaw registration

The repository-level `openclaw.json` registers this MCP server as `smartpm`.
Agents can use that server instead of embedding SmartPM HTTP credentials in each skill.

## Production notes

- Authentication stays in environment variables and is never included in tool output.
- Pagination supports page, pageSize, cursor, and bounded aggregate `limit`.
- Retries are applied to transient HTTP failures: 408, 429, 500, 502, 503, and 504.
- `Retry-After` is honored when SmartPM sends it.
- A minimum interval between requests avoids accidental bursts from parallel agents.
- `smartpmGet` is restricted to `/public/` read-only paths.
