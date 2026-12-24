// The sheet in the README, run for real: quilt-core drives the cell, the engine
// answers it. A stand-in provider replaces the network.
const test = require("node:test");
const assert = require("node:assert");
const { AIEngine } = require("../dist/index.js");

const echo = () => {
  const seen = [];
  return {
    seen,
    name: "echo",
    models: { t: { id: "t", name: "T", context_length: 1000 } },
    call: async (config) => {
      seen.push(config);
      return { result: `${config.kind}: ${config.messages ? config.messages.at(-1).content : config.prompt}` };
    },
  };
};

test("an ai cell in a quilt-core sheet reaches the provider with its sub-kind", async () => {
  const { QuiltEngine } = await import("@superinstance/quilt-core");
  const ai = new AIEngine();
  ai.registerProvider("echo", echo(), "unused");
  const quilt = new QuiltEngine("demo", { ai });
  quilt.loadSheet({
    id: "demo",
    title: "demo",
    version: "0.1.0",
    cells: [
      { id: "question", kind: "value", value: "What is Quilt?" },
      { id: "answer", kind: "ai", ai_kind: "ai.llm", provider: "echo", model: "t", prompt: "{{question}}" },
    ],
  });
  const answer = await quilt.get("answer");
  assert.strictEqual(answer.data, "ai.llm: What is Quilt?");
});

test("calls that differ only in messages do not share a cached answer", async () => {
  const ai = new AIEngine();
  const provider = echo();
  ai.registerProvider("echo", provider, "unused");
  const ask = (content) => ai.call({ id: "a", kind: "ai.llm", provider: "echo", model: "t", prompt: "", messages: [{ role: "user", content }] });
  assert.strictEqual(await ask("first"), "ai.llm: first");
  assert.strictEqual(await ask("second"), "ai.llm: second");
  assert.strictEqual(provider.seen.length, 2);
});
