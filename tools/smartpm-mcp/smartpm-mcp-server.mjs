#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_BASE_URL = "https://live.smartpmtech.com";
const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_MIN_INTERVAL_MS = 250;
const MAX_PAGES = 50;

loadDotEnv();

function loadDotEnv() {
  const serverDir = dirname(fileURLToPath(import.meta.url));
  const envPaths = [resolve(serverDir, ".env"), resolve(process.cwd(), ".env")];

  for (const envPath of envPaths) {
    if (!existsSync(envPath)) continue;

    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

      const idx = trimmed.indexOf("=");
      const key = trimmed.slice(0, idx).trim();
      let value = trimmed.slice(idx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
  }
}

function getConfig() {
  const apiKey = process.env.SMARTPM_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("SMARTPM_API_KEY is required in the environment or tools/smartpm-mcp/.env");
  }

  return {
    apiKey,
    baseUrl: (process.env.SMARTPM_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/$/, ""),
    defaultCompanyId: process.env.SMARTPM_COMPANY_ID?.trim(),
    timeoutMs: Number(process.env.SMARTPM_TIMEOUT_MS || DEFAULT_TIMEOUT_MS),
    maxRetries: Number(process.env.SMARTPM_MAX_RETRIES || DEFAULT_MAX_RETRIES),
    minIntervalMs: Number(process.env.SMARTPM_MIN_INTERVAL_MS || DEFAULT_MIN_INTERVAL_MS),
  };
}

const config = getConfig();
let lastRequestAt = 0;

const OptionalString = z.string().trim().min(1).optional();
const PaginationInput = {
  companyId: OptionalString.describe("SmartPM company id. Defaults to SMARTPM_COMPANY_ID."),
  page: z.number().int().positive().optional().describe("One-based page number."),
  pageSize: z.number().int().positive().max(500).optional().describe("Records per page."),
  cursor: OptionalString.describe("Cursor token for cursor-paginated SmartPM endpoints."),
  limit: z.number().int().positive().max(5000).optional().describe("Maximum total records to return."),
};

function withPagination(extra = {}) {
  return { ...PaginationInput, ...extra };
}

function companyIdFrom(input) {
  const companyId = input.companyId || config.defaultCompanyId;
  if (!companyId) throw new Error("companyId is required when SMARTPM_COMPANY_ID is not set");
  return companyId;
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function retryDelayMs(attempt, response) {
  const retryAfter = response?.headers?.get("retry-after");
  if (retryAfter) {
    const asSeconds = Number(retryAfter);
    if (Number.isFinite(asSeconds)) return Math.max(0, asSeconds * 1000);
    const asDate = Date.parse(retryAfter);
    if (!Number.isNaN(asDate)) return Math.max(0, asDate - Date.now());
  }
  return Math.min(500 * 2 ** attempt, 5000);
}

async function respectRateLimit() {
  const elapsed = Date.now() - lastRequestAt;
  if (elapsed < config.minIntervalMs) await sleep(config.minIntervalMs - elapsed);
  lastRequestAt = Date.now();
}

function buildUrl(path, params = {}) {
  const url = new URL(`${config.baseUrl}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  return url;
}

function normalizeError(error, context) {
  return {
    ok: false,
    source: "smartpm",
    context,
    error: {
      name: error.name || "Error",
      message: error.message || String(error),
      status: error.status,
      details: error.details,
    },
  };
}

async function smartpmRequest(path, { companyId, query, method = "GET", body } = {}) {
  const headers = {
    Accept: "application/json",
    "X-API-KEY": config.apiKey,
  };
  if (companyId) headers["X-COMPANY-ID"] = companyId;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let lastError;
  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
      await respectRateLimit();
      const response = await fetch(buildUrl(path, query), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });

      const text = await response.text();
      const contentType = response.headers.get("content-type") || "";
      const data = text && contentType.includes("application/json") ? JSON.parse(text) : text;

      if (response.ok) {
        return {
          ok: true,
          status: response.status,
          path,
          data,
          pagination: extractPagination(data, response.headers),
        };
      }

      const error = new Error(`SmartPM ${path} returned HTTP ${response.status}`);
      error.status = response.status;
      error.details = data;
      lastError = error;

      if (![408, 429, 500, 502, 503, 504].includes(response.status) || attempt === config.maxRetries) {
        throw error;
      }
      await sleep(retryDelayMs(attempt, response));
    } catch (error) {
      lastError = error;
      if (attempt === config.maxRetries || error.name === "SyntaxError") throw error;
      await sleep(retryDelayMs(attempt));
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError;
}

function extractPagination(data, headers) {
  const payload = data && typeof data === "object" ? data : {};
  return {
    nextCursor: payload.nextCursor || payload.next_cursor || payload.cursor || undefined,
    nextPage: payload.nextPage || payload.next_page || undefined,
    total: payload.total || payload.totalCount || payload.total_count || headers.get("x-total-count") || undefined,
  };
}

function recordsFrom(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [data];
  for (const key of ["data", "items", "results", "records", "projects", "risks", "schedules", "baselines"]) {
    if (Array.isArray(data[key])) return data[key];
  }
  return [data];
}

async function paginatedGet(path, input = {}) {
  const companyId = companyIdFrom(input);
  const limit = input.limit || input.pageSize || 250;
  const pageSize = input.pageSize || Math.min(limit, 250);
  const collected = [];
  const pages = [];
  let cursor = input.cursor;
  let page = input.page || 1;

  for (let pageCount = 0; pageCount < MAX_PAGES && collected.length < limit; pageCount += 1) {
    const result = await smartpmRequest(path, {
      companyId,
      query: { page, pageSize, limit: pageSize, cursor },
    });
    const records = recordsFrom(result.data);
    collected.push(...records);
    pages.push({ page, status: result.status, count: records.length, pagination: result.pagination });

    cursor = result.pagination.nextCursor;
    const nextPage = result.pagination.nextPage;
    if (cursor) continue;
    if (nextPage && nextPage !== page) {
      page = Number(nextPage);
      continue;
    }
    if (records.length < pageSize) break;
    page += 1;
  }

  return {
    ok: true,
    source: "smartpm",
    path,
    count: Math.min(collected.length, limit),
    data: collected.slice(0, limit),
    pages,
  };
}

function toolResult(payload) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function endpointWithScenario(input, suffix) {
  return `/public/v1/projects/${encodeURIComponent(input.projectId)}/scenarios/${encodeURIComponent(
    input.scenarioId,
  )}/${suffix}`;
}

async function safeCall(context, fn) {
  try {
    return toolResult(await fn());
  } catch (error) {
    return toolResult(normalizeError(error, context));
  }
}

const server = new McpServer({
  name: "smartpm-mcp",
  version: "0.1.0",
});

server.registerTool(
  "getProjects",
  {
    title: "Get SmartPM projects",
    description: "List SmartPM projects with pagination.",
    inputSchema: withPagination(),
  },
  async (input) => safeCall("getProjects", () => paginatedGet("/public/v1/projects", input)),
);

server.registerTool(
  "getRisks",
  {
    title: "Get SmartPM risks",
    description: "List project scenario risks from SmartPM.",
    inputSchema: withPagination({
      projectId: z.string().trim().min(1),
      scenarioId: z.string().trim().min(1),
    }),
  },
  async (input) => safeCall("getRisks", () => paginatedGet(endpointWithScenario(input, "risks"), input)),
);

server.registerTool(
  "getSchedules",
  {
    title: "Get SmartPM schedules",
    description: "List project scenario schedule records from SmartPM.",
    inputSchema: withPagination({
      projectId: z.string().trim().min(1),
      scenarioId: z.string().trim().min(1),
    }),
  },
  async (input) => safeCall("getSchedules", () => paginatedGet(endpointWithScenario(input, "schedules"), input)),
);

server.registerTool(
  "getBaselines",
  {
    title: "Get SmartPM baselines",
    description: "List project scenario baselines from SmartPM.",
    inputSchema: withPagination({
      projectId: z.string().trim().min(1),
      scenarioId: z.string().trim().min(1),
    }),
  },
  async (input) => safeCall("getBaselines", () => paginatedGet(endpointWithScenario(input, "baselines"), input)),
);

server.registerTool(
  "getProjectHealth",
  {
    title: "Get SmartPM project health",
    description: "Fetch project health for a specific project scenario.",
    inputSchema: {
      companyId: OptionalString,
      projectId: z.string().trim().min(1),
      scenarioId: z.string().trim().min(1),
    },
  },
  async (input) =>
    safeCall("getProjectHealth", async () => {
      const companyId = companyIdFrom(input);
      const path = endpointWithScenario(input, "project-health");
      return { ok: true, source: "smartpm", ...(await smartpmRequest(path, { companyId })) };
    }),
);

server.registerTool(
  "getScheduleCompression",
  {
    title: "Get SmartPM schedule compression",
    description: "Fetch schedule compression metrics for a project scenario.",
    inputSchema: {
      companyId: OptionalString,
      projectId: z.string().trim().min(1),
      scenarioId: z.string().trim().min(1),
    },
  },
  async (input) =>
    safeCall("getScheduleCompression", async () => {
      const companyId = companyIdFrom(input);
      const path = endpointWithScenario(input, "schedule-compression");
      return { ok: true, source: "smartpm", ...(await smartpmRequest(path, { companyId })) };
    }),
);

server.registerTool(
  "getSchedulePerformanceIndex",
  {
    title: "Get SmartPM schedule performance index",
    description: "Fetch schedule performance index metrics for a project scenario.",
    inputSchema: {
      companyId: OptionalString,
      projectId: z.string().trim().min(1),
      scenarioId: z.string().trim().min(1),
    },
  },
  async (input) =>
    safeCall("getSchedulePerformanceIndex", async () => {
      const companyId = companyIdFrom(input);
      const path = endpointWithScenario(input, "schedule-performance-index");
      return { ok: true, source: "smartpm", ...(await smartpmRequest(path, { companyId })) };
    }),
);

server.registerTool(
  "getPortfolioSummary",
  {
    title: "Get SmartPM portfolio summary",
    description: "Return a compact portfolio summary from projects and optional scenario health checks.",
    inputSchema: withPagination({
      projectScenarioPairs: z
        .array(
          z.object({
            projectId: z.string().trim().min(1),
            scenarioId: z.string().trim().min(1),
          }),
        )
        .max(25)
        .optional()
        .describe("Optional explicit project/scenario pairs to include health metrics for."),
    }),
  },
  async (input) =>
    safeCall("getPortfolioSummary", async () => {
      const projects = await paginatedGet("/public/v1/projects", { ...input, limit: input.limit || 100 });
      const health = [];

      for (const pair of input.projectScenarioPairs || []) {
        const path = endpointWithScenario(pair, "project-health");
        const result = await smartpmRequest(path, { companyId: companyIdFrom(input) });
        health.push({ projectId: pair.projectId, scenarioId: pair.scenarioId, status: result.status, data: result.data });
      }

      return {
        ok: true,
        source: "smartpm",
        projectCount: projects.count,
        projects: projects.data,
        health,
      };
    }),
);

server.registerTool(
  "smartpmGet",
  {
    title: "SmartPM GET",
    description: "Advanced read-only GET against a SmartPM API path. Use only when a named tool is unavailable.",
    inputSchema: {
      companyId: OptionalString,
      path: z.string().trim().startsWith("/public/"),
      query: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
    },
  },
  async (input) =>
    safeCall("smartpmGet", async () => {
      const companyId = companyIdFrom(input);
      return { ok: true, source: "smartpm", ...(await smartpmRequest(input.path, { companyId, query: input.query })) };
    }),
);

const transport = new StdioServerTransport();
await server.connect(transport);
