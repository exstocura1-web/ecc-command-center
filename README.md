# ECC Command Center

**SmartPM reporting → Agentic reasoning → Human approval → n8n execution**

A lightweight, production-grade automation layer for AEC/project management. Currently built with:
- Python Telegram bot (existing worker)
- n8n workflows (SmartPM API integration, PDF processing, reporting)
- Future: OpenClaw agent (multi-channel, skills, browser automation)

## What I'm Building
- Real-time SmartPM data pulls via n8n
- Agentic interpretation of reports
- Mandatory human-in-the-loop approval before any downstream action
- Persistent conversation memory over Telegram

## Tech Stack
- **Python** + python-telegram-bot / aiogram (current worker)
- **n8n** (core automation engine)
- **SmartPM API**
- **OpenAI + Anthropic** (LLM layer)
- **OpenClaw** (planned 24/7 multi-channel agent)

## SmartPM MCP Tooling

This workspace now includes a production-oriented SmartPM MCP server for OpenClaw agents:

- `tools/smartpm-mcp/` - MCP server, example client, and usage docs.
- `skills/smartpm-stress-tester/` - OpenClaw skill that can route SmartPM reads through MCP with `SMARTPM_USE_MCP=true`.
- `openclaw.json` - registers the `smartpm` MCP server for agents.

## What I Need Feedback On (Peer Review Request)
I'm looking for honest, technical feedback from experienced automation / agent builders. Specifically:

1. **Python worker architecture** – Is the current Telegram handler structure clean/scalable?
2. **n8n workflow design** – Any security, error-handling, or performance improvements?
3. **Human approval pattern** – Best practices for safe agentic + approval flows?
4. **Future OpenClaw migration** – What should I watch out for when moving to full OpenClaw skills?
5. **General code quality / security** – Anything glaring?

## How to Contribute / Review
- Look at `python-worker/` and `n8n-workflows/`
- Open a **Discussion** or **Issue** with your thoughts
- Or open a PR with suggestions

Thank you in advance to anyone who takes a look!

---

**Status**: Pre-Mac Mini (May 2026). Currently running on local Python worker + n8n.
