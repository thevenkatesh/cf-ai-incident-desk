import { DurableObject } from "cloudflare:workers";
import { TASKS, demoReply, infer } from "./triage.js";

const phases = ["Investigating", "Identified", "Monitoring", "Resolved"];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fresh = () => ({ version: 0, phase: phases[0], turns: [] });
const respond = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
const fail = (error, code = 400) => respond({ error }, code);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/incident") return fail("Unknown endpoint.", 404);
    if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method))
      return fail("Unsupported method.", 405);
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return fail("Use the same origin.", 403);
    const key = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!key || !uuid.test(key)) return fail("Missing or invalid incident key.", 401);
    if (request.method !== "GET") {
      if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json")
        return fail("Send JSON.", 415);
      if (Number(request.headers.get("Content-Length")) > 8192)
        return fail("Request too large.", 413);
    }
    if (request.method === "POST" && env.LIMIT) {
      const ip = request.headers.get("CF-Connecting-IP") || "local";
      const { success } = await env.LIMIT.limit({ key: ip });
      if (!success) return fail("Too many messages. Please wait a minute.", 429);
    }
    return env.INCIDENTS.getByName(key.toLowerCase()).fetch(request);
  },
};

export class Incident extends DurableObject {
  busy = false;

  async alarm() {
    await this.ctx.storage.deleteAll();
  }

  async fetch(request) {
    const store = this.ctx.storage;
    const demo = this.env.MODE === "demo";
    const show = (state) => respond({ ...state, demo });
    if (request.method === "GET") return show((await store.get("case")) ?? fresh());

    let input;
    try {
      const body = await request.text();
      if (body.length > 8192) return fail("Request too large.", 413);
      input = JSON.parse(body);
    } catch {
      return fail("Invalid JSON.");
    }

    // AI calls yield to other events. Take the guard before reading storage.
    if (this.busy) return fail("This incident is being updated. Retry shortly.", 409);
    this.busy = true;
    try {
      const state = (await store.get("case")) ?? fresh();
      if (input?.version !== state.version)
        return fail("Incident changed. Refresh and try again.", 409);
      if (request.method === "DELETE") {
        await store.deleteAlarm();
        await store.deleteAll();
        return show(fresh());
      }
      if (request.method === "PATCH") {
        if (!phases.includes(input.phase) || !state.turns.length) return fail("Invalid phase.");
        state.phase = input.phase;
      } else {
        const { kind, text } = input;
        if (!Object.hasOwn(TASKS, kind)) return fail("Unknown action.");
        if (!state.turns.length && kind !== "evidence") return fail("Add an observation first.");
        if (state.turns.length >= 24)
          return fail("Export the incident and start another. Limit is 24 turns.", 422);
        const auto = { handoff: "Draft a shift handoff.", update: "Draft a stakeholder update." };
        const value = auto[kind] ?? (typeof text === "string" ? text.trim() : "");
        if (!value || value.length > 1200) return fail("Enter 1 to 1,200 characters.");
        const turn = { kind, text: value, at: new Date().toISOString() };
        try {
          turn.answer = demo ? demoReply(state, turn) : await infer(this.env.AI, state, turn);
        } catch {
          return fail("Workers AI did not respond. Your message was not saved. Please retry.", 502);
        }
        state.turns.push(turn);
      }
      state.version++;
      await store.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
      await store.put("case", state);
      return show(state);
    } finally {
      this.busy = false;
    }
  }
}
