// Run against an already running local demo. No AI calls or account needed.
import assert from "node:assert/strict";
const url = new URL("/api/incident", process.env.BASE_URL || "http://127.0.0.1:8787");
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname), "Use the local demo only");
async function request(id, method = "GET", payload, expected = 200) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: "Bearer " + id, "Content-Type": "application/json" },
    body: payload && JSON.stringify(payload),
  });
  const data = await res.json();
  assert.equal(res.status, expected, JSON.stringify(data));
  return data;
}
const a = crypto.randomUUID(),
  b = crypto.randomUUID();
assert.equal((await request(a)).demo, true, "Start the demo with npm start");
await request("bad", "GET", undefined, 401);
const first = { version: 0, kind: "evidence", text: "Kafka lag is 48k" };
await request(a, "POST", { ...first, text: " " }, 400);
await request(a, "POST", { ...first, text: "a".repeat(1201) }, 400);
await request(a, "POST", { ...first, kind: "question" }, 400);
const state = await request(a, "POST", first);
assert.match(state.turns[0].answer, /partition/);
assert.equal((await request(b)).turns.length, 0);
assert.equal((await request(a)).turns.length, 1);
await request(a, "POST", first, 409);
const phase = await request(a, "PATCH", { version: 1, phase: "Monitoring" });
assert.equal(phase.phase, "Monitoring");
const next = await request(a, "POST", { version: 2, kind: "handoff" });
assert.match(next.turns[1].answer, /Monitoring/);
assert.match(next.turns[1].answer, /Kafka lag is 48k/);
const attempts = await Promise.all(
  [1, 2].map(() =>
    fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer " + a, "Content-Type": "application/json" },
      body: JSON.stringify({ version: 3, kind: "update" }),
    }),
  ),
);
assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
await Promise.all(attempts.map((r) => r.text()));
await request(a, "DELETE", { version: 4 });
assert.equal((await request(a)).turns.length, 0);
console.log(
  "Local API checks passed: validation, isolation, history, phase, handoff, concurrent writes and deletion.",
);
