# SmartPM Stress Tester

Stress-tests SmartPM access patterns for OpenClaw agents and validates that SmartPM reads remain structured, authenticated, and easy to route through MCP.

## Preferred mode: MCP

Set `SMARTPM_USE_MCP=true` to call the local SmartPM MCP server in `tools/smartpm-mcp/`.

```bash
export SMARTPM_API_KEY="..."
export SMARTPM_COMPANY_ID="..."
export SMARTPM_USE_MCP=true
node skills/smartpm-stress-tester/stress-test.mjs
```

## Direct HTTP fallback

If `SMARTPM_USE_MCP` is unset, the skill reads SmartPM directly with the same API key and company id.

```bash
export SMARTPM_API_KEY="..."
export SMARTPM_COMPANY_ID="..."
node skills/smartpm-stress-tester/stress-test.mjs
```

## Environment

- `SMARTPM_API_KEY` - required SmartPM API key.
- `SMARTPM_COMPANY_ID` - default company id.
- `SMARTPM_BASE_URL` - optional, defaults to `https://live.smartpmtech.com`.
- `SMARTPM_USE_MCP` - optional, set to `true` to route through MCP.
- `SMARTPM_PROJECT_ID` and `SMARTPM_SCENARIO_ID` - optional pair for project health checks.

The stress tester only performs read operations.
