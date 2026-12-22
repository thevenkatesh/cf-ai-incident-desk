import test from "node:test";
import assert from "node:assert/strict";
import { SYSTEM, MODEL, TASKS, buildMessages, demoReply, infer } from "../src/triage.js";

const note = (text) => ({ kind: "evidence", text, answer: "Hypothesis only" });
const chat = { phase: "Investigating", turns: [note("5xx after a deployment")] };
const question = { kind: "question", text: "What was the first report?" };

test("A follow-up question can recall the first report", () => {
  assert.match(demoReply(chat, question), /\[E1\] 5xx after a deployment/);
});
test("Questions and AI guesses do not turn into evidence", () => {
  const state = { ...chat, turns: [...chat.turns, { ...question, answer: "Speculation" }] };
  const messages = buildMessages(state, note("Stable healthy"));
  const last = JSON.parse(messages.at(-1).content);
  assert.deepEqual(
    last.evidence.map((n) => n.text),
    ["5xx after a deployment", "Stable healthy"],
  );
  assert.equal(last.evidence[1].ref, "E2");
  assert.equal(messages.filter((m) => m.role === "system").length, 1);
  assert.equal(messages[0].content, SYSTEM + "\nTask: " + TASKS.evidence);
});
test("The context retains the first observation and five latest with stable references", () => {
  const state = { ...chat, turns: Array.from({ length: 15 }, (_, i) => note(String(i))) };
  const messages = buildMessages(state, question);
  assert.equal(messages.length, 8);
  const data = JSON.parse(messages.at(-1).content);
  assert.equal(data.question, question.text);
  assert.deepEqual(
    data.evidence.map((n) => n.ref),
    ["E1", "E11", "E12", "E13", "E14", "E15"],
  );
});
test("Live adapter calls the correct model and returns text", async () => {
  const fake = {
    run: async (model, input) => {
      assert.equal(model, MODEL);
      assert.equal(input.messages.at(-1).role, "user");
      assert.equal(input.temperature, 0.2);
      return { response: "  Check error rates [E1].  " };
    },
  };
  assert.equal(await infer(fake, chat, question), "Check error rates [E1].");
});
test("An empty model response does not silently fall back to the demo", async () => {
  await assert.rejects(infer({ run: async () => ({ response: "" }) }, chat, question), /Empty/);
});
test("A stable baseline changes the demo follow-up", () => {
  const reply = demoReply(chat, note("Stable version is at 0.2% in the same region."));
  assert.match(reply, /one endpoint or response code/);
  assert.doesNotMatch(reply, /What does the stable version show/);
});
