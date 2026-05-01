#!/usr/bin/env node
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "../..");
const smartpmMcpClientPath = resolve(repoRoot, "tools/smartpm-mcp/smartpm-mcp-client.mjs");
const DEFAULT_BASE_URL = "https://live.smartpmtech.com";

function envEnabled(name) {
  return ["1", "true", "yes", "on"].includes(String(process.env[name] || "").toLowerCase());
}

function requireSmartPMConfig(input = {}) {
  const apiKey = process.env.SMARTPM_API_KEY?.trim();
  const companyId = input.companyId || process.env.SMARTPM_COMPANY_ID?.trim();

  if (!apiKey) throw new Error("SMARTPM_API_KEY is required");
  if (!companyId) throw new Error("companyId is required when SMARTPM_COMPANY_ID is not set");

  return {
    apiKey,
    companyId,
    baseUrl: (process.env.SMARTPM_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/, ""),
  };
}

function parseToolPayload(result) {
  const text = result.content?.find((part) => part.type === "text")?.text;
  if (!text) return result;
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, source: "smartpm-mcp", error: { message: "MCP tool returned non-JSON text" }, raw: text };
  }
}

export async function callSmartPMViaMcp(toolName, args = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [smartpmMcpClientPath, "call", toolName, JSON.stringify(args)], {
      cwd: repoRoot,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      if (code !== 0) {
        rejectPromise(new Error(stderr.trim() || `SmartPM MCP client exited with ${code}`));
        return;
      }
      resolvePromise(parseToolPayload({ content: [{ type: "text", text: stdout }] }));
    });
  });
}

export async function callSmartPMDirect(path, { companyId, query } = {}) {
  const config = requireSmartPMConfig({ companyId });
  const url = new URL(`${config.baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "X-API-KEY": config.apiKey,
      "X-COMPANY-ID": config.companyId,
    },
    signal: AbortSignal.timeout(Number(process.env.SMARTPM_TIMEOUT_MS || 8000)),
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    return {
      ok: false,
      source: "smartpm-http",
      status: response.status,
      error: { message: `SmartPM returned HTTP ${response.status}`, details: data },
    };
  }

  return { ok: true, source: "smartpm-http", status: response.status, data };
}

export async function getSmartPMProjects(input = {}) {
  if (envEnabled("SMARTPM_USE_MCP")) {
    return callSmartPMViaMcp("getProjects", input);
  }

  return callSmartPMDirect("/public/v1/projects", {
    companyId: input.companyId,
    query: {
      page: input.page,
      pageSize: input.pageSize,
      limit: input.limit,
      cursor: input.cursor,
    },
  });
}

export async function getSmartPMProjectHealth(input) {
  if (!input?.projectId || !input?.scenarioId) {
    throw new Error("projectId and scenarioId are required");
  }

  if (envEnabled("SMARTPM_USE_MCP")) {
    return callSmartPMViaMcp("getProjectHealth", input);
  }

  return callSmartPMDirect(
    `/public/v1/projects/${encodeURIComponent(input.projectId)}/scenarios/${encodeURIComponent(
      input.scenarioId,
    )}/project-health`,
    { companyId: input.companyId },
  );
}

export async function getSmartPMPortfolioSummary(input = {}) {
  if (envEnabled("SMARTPM_USE_MCP")) {
    return callSmartPMViaMcp("getPortfolioSummary", input);
  }

  const projects = await getSmartPMProjects(input);
  return {
    ok: projects.ok,
    source: projects.source,
    projectCount: Array.isArray(projects.data) ? projects.data.length : undefined,
    projects: projects.data,
  };
}
