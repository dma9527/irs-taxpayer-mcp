import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAdvancedTools } from "./tools/advanced-tools.js";
import { registerComprehensiveTools } from "./tools/comprehensive-tools.js";
import { registerCreditTools } from "./tools/credit-tools.js";
import { registerDeductionTools } from "./tools/deduction-tools.js";
import { registerIrsLookupTools } from "./tools/irs-lookup-tools.js";
import { registerObbbTools } from "./tools/obbb-tools.js";
import { registerPlanningTools } from "./tools/planning-tools.js";
import { registerSmartTools } from "./tools/smart-tools.js";
import { registerStateTaxTools } from "./tools/state-tax-tools.js";
import { registerTaxCalculationTools } from "./tools/tax-calculation-tools.js";

import { registerTaxPlanTools } from "./tools/tax-plan-tools.js";
import { SERVER_VERSION } from "./version.js";
export { SERVER_VERSION } from "./version.js";
export const SERVER_NAME = "irs-taxpayer-mcp";
export const TOOL_COUNT = 45;

export const SERVER_INSTRUCTIONS = [
  "Deterministic US individual tax estimates for TY2024 through TY2026. This is not tax preparation or filing software.",
  "Collect every relevant fact before calculating: filing status, tax year, each income source per spouse, deductions, dependents, payments, and state. If a required fact is unknown, ask the user for the missing fact instead of assuming it.",
  "Then make one complete calculation that receives all facts together. Never add, subtract, or combine numbers from separate tool results, because deductions, credits, phase-outs, and AMT interact.",
  "Use generate_tax_plan for a full plan. It takes ISO exercise spreads, blindness, medical expenses before the 7.5% floor, and mortgage interest directly. It cannot take net investment income from rents, royalties, or passive activities, or state and local taxes known only before the SALT cap. If the user has either, tell them the plan leaves that fact out, and do not move part of the facts to another tool: other tools reject fields they do not define, and splitting facts across calls gives a wrong combined result.",
  "Unsupported years, states, or missing required facts return an error. Report it to the user; do not replace it with an estimate.",
  "Facts sent through an MCP client may be processed by that client's model provider. For calculation without any model, the user can run irs-taxpayer-mcp intake and plan locally.",
].join("\n\n");

export function createTaxServer(): McpServer {
  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
      description:
        "The deterministic engine makes no runtime network requests and stores no taxpayer data. " +
        "Tax facts entered through an MCP client may be processed by that client's model provider; use direct local CLI commands to bypass models.",
    },
    { instructions: SERVER_INSTRUCTIONS },
  );

  registerTaxCalculationTools(server);
  registerDeductionTools(server);
  registerIrsLookupTools(server);
  registerCreditTools(server);
  registerStateTaxTools(server);
  registerPlanningTools(server);
  registerObbbTools(server);
  registerComprehensiveTools(server);
  registerAdvancedTools(server);
  registerSmartTools(server);
  registerTaxPlanTools(server);

  return server;
}
