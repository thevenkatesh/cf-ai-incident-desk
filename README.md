# Incident Desk

An on-call engineer sees checkout failures after a canary release. Is the rollout responsible, or did the whole region slow down? Incident Desk keeps a numbered evidence log, suggests a check that could disprove a hypothesis, and drafts a handoff for the next shift.

**[Prompt history and AI assistance](PROMPTS.md)** · [Worker and coordination](src/worker.js) · [Model and memory](src/triage.js)

## Try the local demo

Use Node.js 22.19 or newer and npm. Run these commands from the directory containing this file.

```sh
npm ci
npm start
```

Open the address printed by Wrangler, normally <http://localhost:8787>. The **Demo · scripted replies** label identifies the local walkthrough. It uses a real local Worker and Durable Object with deterministic replies. No account or inference request is needed. Use synthetic inputs in both modes.

1. Choose **Canary regression**. Read the sample and press the send arrow. The report appears as E1.
2. In **Add evidence**, enter “Stable 5xx are 0.2% in the same region.” Send it. The log now has E2.
3. Switch to **Ask a question**. Ask “What was the first report?” Verify that the log still contains two observations.
4. Select **Monitoring**, refresh the page, and choose **Draft shift handoff**. Compare the draft with E1 and E2. The timestamps in the sidebar record when observations were entered.
5. Try **Draft stakeholder update**. Export the conversation as a text file or use **New incident** to delete the active case.

## Run with Workers AI

Stop the demo first. Use a Cloudflare account with Workers AI access.

```sh
npx wrangler login
npm run dev
```

Look for **Workers AI · Llama 3.3**. Start a new conversation with a sample, then ask “What observation would weaken the deployment hypothesis?” The Worker calls Llama 3.3 through the remote AI binding. Inference uses your Cloudflare account even during local development and may incur charges. An inference failure returns an error without storing a partial turn. Live mode never substitutes a scripted reply.

To check the production bundle locally, run `npm run check`. To deploy deliberately to your own Cloudflare account, review the Worker name and rate-limit namespace in `wrangler.json`, then run `npm run deploy`. Only do this if you intend to expose the endpoint and pay for any usage. The included rate limit is approximate. Restrict access and set account usage controls before sharing a live deployment.

## How it works

| Component | Implementation |
| --- | --- |
| Chat | The Worker serves responsive HTML, CSS and browser JavaScript from `public/`. The operator can label a message as evidence or a question. |
| Coordination | The Worker routes requests to one Durable Object per random incident key. A version check rejects stale writes. A per-object guard prevents overlapping writes while inference is pending. |
| LLM | The live path calls `env.AI.run` with `@cf/meta/llama-3.3-70b-instruct-fp8-fast` and different instructions for triage, questions, handoffs and status drafts. |
| Memory | A SQLite-backed Durable Object stores the phase and up to 24 turns. The prompt keeps the first report, up to five later observations and excerpts from three recent exchanges. Only operator-designated evidence gets a reference number. |

A refresh reuses the incident key in local storage. Anyone with this key can read or change the case. This is a single-browser demo without user accounts. Never paste real customer data, secrets or internal logs. Each successful change schedules deletion after 24 hours of inactivity. A manual reset clears the active record and changes the browser key. Exported files remain on the device.

The model has no tools to change infrastructure or send updates. Its references can be wrong. Review recommendations and drafts against the evidence before using them. Older observations beyond the context window remain visible in the full conversation and export.

## Tests

```sh
npm test
npm run check
```

With `npm start` running, open a second terminal in this directory and run `npm run test:api`. For another local port use `BASE_URL=http://127.0.0.1:8790 npm run test:api`.

The unit tests exercise prompt construction, evidence retention, scripted follow-ups and a simulated AI binding. The API checks run against the local Worker and cover case isolation, input validation, concurrent updates, persistence and deletion. The dry run checks the bundle and bindings. A live account is required to evaluate the model itself.

## Cloudflare references

- [Llama 3.3 70B model and request format](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/)
- [Workers AI bindings and local development](https://developers.cloudflare.com/workers-ai/configuration/bindings/)
- [Durable Objects](https://developers.cloudflare.com/durable-objects/get-started/)
- [Worker static assets](https://developers.cloudflare.com/workers/static-assets/binding/)
- [Rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
