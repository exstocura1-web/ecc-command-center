#!/usr/bin/env node
import {
  getSmartPMPortfolioSummary,
  getSmartPMProjectHealth,
  getSmartPMProjects,
} from "./smartpm-access.mjs";

const command = process.argv[2] || "portfolio";

function readJsonEnv(name, fallback) {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  return JSON.parse(raw);
}

async function main() {
  if (command === "projects") {
    console.log(JSON.stringify(await getSmartPMProjects({ limit: 25 }), null, 2));
    return;
  }

  if (command === "health") {
    if (!process.env.SMARTPM_PROJECT_ID || !process.env.SMARTPM_SCENARIO_ID) {
      throw new Error("SMARTPM_PROJECT_ID and SMARTPM_SCENARIO_ID are required for health checks");
    }
    console.log(
      JSON.stringify(
        await getSmartPMProjectHealth({
          projectId: process.env.SMARTPM_PROJECT_ID,
          scenarioId: process.env.SMARTPM_SCENARIO_ID,
        }),
        null,
        2,
      ),
    );
    return;
  }

  if (command === "portfolio") {
    console.log(
      JSON.stringify(
        await getSmartPMPortfolioSummary({
          limit: 50,
          projectScenarioPairs: readJsonEnv("SMARTPM_PROJECT_SCENARIO_PAIRS", []),
        }),
        null,
        2,
      ),
    );
    return;
  }

  throw new Error(`Unknown stress-test command: ${command}`);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exitCode = 1;
});
