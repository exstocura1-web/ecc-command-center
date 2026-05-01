#!/usr/bin/env node
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const serverPath = resolve(__dirname, "smartpm-mcp-server.mjs");

function parseJsonArg(raw, fallback = {}) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`Expected JSON argument. Received: ${raw}`);
  }
}

function parseToolText(result) {
  const text = result.content?.find((part) => part.type === "text")?.text;
  if (!text) return result;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function main() {
  const [command = "listTools", maybeToolName, maybeArgs] = process.argv.slice(2);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: process.env,
  });

  const client = new Client(
    {
      name: "smartpm-mcp-example-client",
      version: "0.1.0",
    },
    {
      capabilities: {},
    },
  );

  await client.connect(transport);

  try {
    if (command === "listTools") {
      const tools = await client.listTools();
      console.log(JSON.stringify(tools.tools, null, 2));
      return;
    }

    if (command === "call") {
      if (!maybeToolName) throw new Error("Usage: node smartpm-mcp-client.mjs call <toolName> '<jsonArgs>'");
      const result = await client.callTool({
        name: maybeToolName,
        arguments: parseJsonArg(maybeArgs),
      });
      console.log(JSON.stringify(parseToolText(result), null, 2));
      return;
    }

    throw new Error(`Unknown command: ${command}`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exitCode = 1;
});
