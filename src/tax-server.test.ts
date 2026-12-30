import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { createTaxServer } from "./tax-server.js";

interface ConnectedServer {
  instructions: string;
  toolInputFields: Map<string, Set<string>>;
}

function collectFieldNames(schema: unknown, names: Set<string>): void {
  if (typeof schema !== "object" || schema === null) return;
  if ("properties" in schema && typeof schema.properties === "object" && schema.properties !== null) {
    for (const [name, child] of Object.entries(schema.properties)) {
      names.add(name);
      collectFieldNames(child, names);
    }
  }
  if ("items" in schema) collectFieldNames(schema.items, names);
}

async function connect(): Promise<ConnectedServer> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createTaxServer().connect(serverTransport);
  const client = new Client({ name: "instructions-test", version: "1.0.0" });
  await client.connect(clientTransport);
  const instructions = client.getInstructions() ?? "";
  const { tools } = await client.listTools();
  await client.close();

  const toolInputFields = new Map<string, Set<string>>();
  for (const tool of tools) {
    const names = new Set<string>();
    collectFieldNames(tool.inputSchema, names);
    toolInputFields.set(tool.name, names);
  }
  return { instructions, toolInputFields };
}

describe("server instructions", () => {
  it("are sent to clients during initialization and stay short", async () => {
    const { instructions } = await connect();

    expect(instructions.length).toBeGreaterThan(200);
    expect(instructions.length).toBeLessThanOrEqual(1500);
  });

  it("require collecting every fact before one complete calculation", async () => {
    const { instructions } = await connect();

    expect(instructions).toMatch(/collect every relevant fact before calculating/i);
    expect(instructions).toMatch(/never add, subtract, or combine numbers from separate tool results/i);
    expect(instructions).toMatch(/ask the user for the missing fact/i);
  });

  it("name only tools that exist", async () => {
    const { instructions, toolInputFields } = await connect();
    const mentioned = instructions.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) ?? [];

    expect(mentioned.length).toBeGreaterThan(0);
    for (const toolName of mentioned) {
      expect(toolInputFields.has(toolName), `${toolName} is not a registered tool`).toBe(true);
    }
  });

  it("never send planner facts to a tool that would drop the others", async () => {
    const { instructions, toolInputFields } = await connect();
    const mentioned = new Set(instructions.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) ?? []);

    // Splitting planner facts across tools cannot give one complete calculation.
    expect([...mentioned]).toEqual(["generate_tax_plan"]);
    expect(instructions).toMatch(/rents, royalties, or passive activities/);
    expect(instructions).toMatch(/before the SALT cap/);
    expect(instructions).toMatch(/do not move part of the facts to another tool/i);
    for (const fieldName of ["netInvestmentIncome", "stateLocalTaxesPaid"]) {
      expect(toolInputFields.get("generate_tax_plan")?.has(fieldName)).toBe(false);
    }
  });

  it.each(["isoExerciseSpread", "blind", "spouseBlind", "medicalExpenses", "mortgageInterest"])(
    "let generate_tax_plan take %s directly",
    async (fieldName) => {
      const { toolInputFields } = await connect();

      expect(toolInputFields.get("generate_tax_plan")?.has(fieldName)).toBe(true);
    },
  );

  it("state the privacy boundary and the no-model path", async () => {
    const { instructions } = await connect();

    expect(instructions).toMatch(/model provider/i);
    expect(instructions).toContain("irs-taxpayer-mcp intake");
    expect(instructions).toMatch(/not tax preparation or filing/i);
  });

  it("avoid forbidden punctuation and words", async () => {
    const { instructions } = await connect();

    expect(instructions).not.toMatch(/[\u2013\u2014\u2190-\u21FF]/);
    expect(instructions).not.toMatch(/comprehensive/i);
  });
});

describe("tool input validation", () => {
  async function callWith(name: string, args: Record<string, unknown>) {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createTaxServer().connect(serverTransport);
    const client = new Client({ name: "strict-input-test", version: "1.0.0" });
    await client.connect(clientTransport);
    try {
      const result = await client.callTool({ name, arguments: args });
      const text = Array.isArray(result.content)
        ? result.content.map((part) => (typeof part === "object" && part !== null && "text" in part ? String(part.text) : "")).join(" ")
        : "";
      return { isError: result.isError === true, text };
    } catch (error) {
      return { isError: true, text: error instanceof Error ? error.message : String(error) };
    } finally {
      await client.close();
    }
  }

  it("rejects a field the tool does not define instead of dropping it", async () => {
    const base = { taxYear: 2026, filingStatus: "single", grossIncome: 200000 };
    expect((await callWith("calculate_federal_tax", base)).isError).toBe(false);
    const rejected = await callWith("calculate_federal_tax", { ...base, medicalExpenses: 30000 });
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toMatch(/medicalExpenses/);
  });

  it("rejects an unknown top-level field in generate_tax_plan", async () => {
    const rejected = await callWith("generate_tax_plan", {
      taxYear: 2026,
      filingStatus: "single",
      income: { w2: 100000 },
      netInvestmentIncome: 5000,
    });
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toMatch(/netInvestmentIncome/);
  });

  it("publishes additionalProperties false for every tool", async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createTaxServer().connect(serverTransport);
    const client = new Client({ name: "strict-schema-test", version: "1.0.0" });
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    await client.close();
    const open = tools.filter((tool) => tool.inputSchema.additionalProperties !== false).map((tool) => tool.name);
    expect(open).toEqual([]);
  });
});
