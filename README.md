# @superinstance/quilt-ai — AI cells for Quilt

> **4 providers. 8 cell kinds. 1 uniform interface.**

AI as a first-class cell kind in [Quilt](https://github.com/SuperInstance/quilt). Every LLM call, embedding, image, translation, sentiment, and code generation is a reactive cell that propagates with the rest of your sheet.

```mermaid
flowchart LR
    t["input.text"] --> e["ai.embed<br/>(BGE)"]
    e --> v["vector.search<br/>(top-K)"]
    v --> l["ai.llm<br/>(z.ai)"]
    l --> a["answer"]
    z["ai.zai<br/>(expensive)"] --> r["router"]
    d["ai.deepseek<br/>(cheap)"] --> r
    b["budget.over"] --> r
    r --> a
    classDef provider fill:#1b2a4a,stroke:#e8a54b,color:#f5ead6
    class z,d provider
```

<!-- mermaid replaces the old ASCII sketch; the metaphor is unchanged:
     one sheet, reactive cells, the router spending tokens only when it must. -->

## Install

```bash
npm install @superinstance/quilt-ai
```

Release 0.1.0 on npm does not yet run `ai` cells from a sheet (the fix is in this repo, not yet published). Calling the engine directly works on 0.1.0.

## Quick start

No API key needed for this one: a stand-in provider answers, so you can see the wiring.

```javascript
// demo.mjs
import { AIEngine } from '@superinstance/quilt-ai';

const ai = new AIEngine();
ai.registerProvider('echo', {
  name: 'echo',
  models: { t: { id: 't', name: 'T', context_length: 1000 } },
  call: async (config) => ({ result: `you asked: ${config.prompt}` }),
}, 'unused');

console.log(await ai.call({ kind: 'ai.llm', provider: 'echo', model: 't', prompt: 'What is Quilt?' }));
// you asked: What is Quilt?
```

For a real model, set a key and name the provider:

```javascript
import { createEngine } from '@superinstance/quilt-ai';

const ai = createEngine(); // reads ZAI_TOKEN, KIMI_TOKEN, DEEPSEEK_TOKEN, CLOUDFLARE_TOKEN
const answer = await ai.call({ kind: 'ai.llm', provider: 'zai', model: 'glm-4.5', prompt: 'What is Quilt?' });
```

Or wire it into a Quilt sheet (from a clone of this repo until the next release). In a sheet the kind is `ai` and the sub-kind goes in `ai_kind`:

```javascript
import { QuiltEngine } from '@superinstance/quilt-core';
import { createEngine } from '@superinstance/quilt-ai';

const quilt = new QuiltEngine('demo', { ai: createEngine() });
quilt.loadSheet({
  id: 'demo',
  title: 'demo',
  version: '0.1.0',
  cells: [
    { id: 'question', kind: 'value', value: 'What is Quilt?' },
    { id: 'answer', kind: 'ai', ai_kind: 'ai.llm', provider: 'zai', model: 'glm-4.5', prompt: '{{question}}' },
  ],
});

const answer = await quilt.get('answer');
console.log(answer.data ?? answer.error);
```

## The 4 providers

| Provider | Best for | Models | Cost |
|----------|----------|--------|------|
| **z.ai** | Coding, reasoning | GLM 4.5, AirX, Flash, 9B | $0.001-$0.002 / 1k |
| **Kimi** | Long context (128k) | v1 8k/32k/128k, K2 | $0.0001-$0.001 / 1k |
| **DeepSeek** | Cheap parallel workers | V3 Flash, R1 Reasoner | $0.0001-$0.002 / 1k |
| **Cloudflare** | Free tier, on-edge | Llama 3.3, Mistral, BGE, SDXL | Free tier 10k neurons/day |

## The 8 cell kinds

| Kind | Input | Output | Example |
|------|-------|--------|---------|
| `ai.llm` | prompt | text | Chat completion |
| `ai.embed` | text | vector | Semantic search |
| `ai.image` | prompt | image URL | Text → image |
| `ai.translate` | text + target | text | Multi-language |
| `ai.sentiment` | text | {label, score} | Classify mood |
| `ai.summarize` | long text | short text | TL;DR |
| `ai.code` | description | code | Code gen |
| `ai.vision` | image + prompt | text | Caption an image |

## The 6 patterns

These are sketches of shapes to build, written in shorthand. They, and the files in [`examples/`](./examples), use `kind: ai.llm` and some cell features that `quilt-core` does not load as written; use the `kind: ai` form above to run them.

### 1. Cascade

```yaml
- id: extract
  kind: ai.llm
  prompt: "Extract entities from: {{text}}"

- id: classify
  kind: ai.llm
  prompt: "Classify sentiment of: {{extract}}"
```

### 2. Fan-out (parallel)

```yaml
- id: draft.zai:     { kind: ai.llm, provider: zai, ... }
- id: draft.kimi:    { kind: ai.llm, provider: kimi, ... }
- id: draft.deepseek: { kind: ai.llm, provider: deepseek, ... }
- id: best:
    kind: ai.llm
    prompt: "Pick best of: {{draft.zai}} {{draft.kimi}} {{draft.deepseek}}"
```

### 3. RAG

```yaml
- id: q.embed:  { kind: ai.embed, input: question }
- id: matches:  { kind: vectorize.search, vector: q.embed, top_k: 5 }
- id: answer:   { kind: ai.llm, prompt: "Context: {{matches}}\nQ: {{question}}" }
```

### 4. Agent loop

```yaml
- id: thought:    { kind: ai.llm, prompt: "What's next?" }
- id: action:     { kind: router, when: thought }
- id: step.advance: { kind: listener, when: "step < 10" }
```

### 5. Cost control

```yaml
- id: answer.premium: { kind: ai.llm, provider: zai, ... }
- id: answer.cheap:   { kind: ai.llm, provider: deepseek, ... }
- id: answer:
    kind: router
    routes:
      - when: "total.cost >= budget"
        then: "answer.cheap"
      - then: "answer.premium"
```

### 6. Memoize

The engine caches answers by the inputs of the call: kind, provider, model, prompt or messages, and the settings that change the answer.

## API

### `AIEngine`

```typescript
const engine = new AIEngine({
  zaiKey?: string,
  kimiKey?: string,
  deepseekKey?: string,
  cloudflareKey?: string,
  cloudflareAccountId?: string,
});

engine.registerProvider(name, provider, apiKey?);
engine.setKey(provider, apiKey);

const result = await engine.call(config, {
  useCache?: boolean,  // default: true
  signal?: AbortSignal,
});

engine.getCost();      // total USD spent
engine.getTokens();    // { prompt, completion, total }
engine.getCacheStats();
engine.clearCache();
```

### `createEngine()`

Reads keys from `process.env`:
- `ZAI_TOKEN`
- `KIMI_TOKEN`
- `DEEPSEEK_TOKEN`
- `CLOUDFLARE_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

## Security

**Never put API keys in YAML sheets.** Sheets are typically committed to git. Nothing scans a sheet for keys, so that is on you.

The 3 layers:

1. **Browser (Quilt Live)**: Calls a proxy URL. Keys never reach the browser.
2. **Cloudflare Worker**: Keys set as Wrangler secrets. Only the Worker has access.
3. **Server (TS / Rust)**: Keys read from environment variables.

## Examples

The [`examples/`](./examples) directory holds sheet sketches (see the note under patterns):

- `01-basic-llm.yaml` — single LLM call
- `02-fanout-3models.yaml` — 3 models in parallel
- `03-rag.yaml` — RAG over a vector store
- `04-agent-loop.yaml` — multi-step agent
- `05-cost-control.yaml` — budget-aware routing
- `06-image-pipeline.yaml` — text → enhanced prompt → image → caption

## Test

```bash
npm test
```

The tests use stand-in providers and make no network calls.

## Part of Quilt

`@superinstance/quilt-ai` is one of the [Quilt](https://github.com/SuperInstance/quilt) family. The list of sibling repos is in [quilt's README](https://github.com/SuperInstance/quilt#-the-repos).

---

## License

MIT
