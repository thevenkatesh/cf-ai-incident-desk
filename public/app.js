const $ = (id) => document.getElementById(id);
const el = (tag, text, cls = "") => {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
};
const samples = [
  [
    "Canary regression",
    "HTTP 5xx",
    "At 14:05 UTC, checkout 5xx rose from 0.2% to 4.8% in US East after a 10% canary deployment. Other regions look normal.",
  ],
  [
    "Consumer backlog",
    "Kafka",
    "At 08:20 UTC, Kafka lag for the receipts group reached 48,000 messages. Inbound traffic stayed flat and users report late receipts.",
  ],
  [
    "Pool saturation",
    "PostgreSQL",
    "At 18:00 UTC, the PostgreSQL connection pool reached 98% utilization. Checkout p95 rose from 220 ms to 1.9 s. CPU is steady.",
  ],
];
let state,
  busy = false,
  kind = "evidence";
const storageKey = "incident-desk.v1";
let key = localStorage.getItem(storageKey) || crypto.randomUUID();
localStorage.setItem(storageKey, key);

for (const [name, tag, text] of samples) {
  const btn = el("button", name);
  btn.append(el("span", tag + "  ↗"));
  btn.onclick = () => {
    $("message").value = text;
    selectKind("evidence");
    $("message").focus();
  };
  $("samples").append(btn);
}

function controls() {
  const n = state?.turns.length ?? 0;
  const blocked = busy || !state;
  for (const id of ["export", "reset", "phase"]) $(id).disabled = blocked || !n;
  for (const id of ["handoff", "update", "question"]) $(id).disabled = blocked || !n || n >= 24;
  for (const id of ["evidence", "message"]) $(id).disabled = blocked || n >= 24;
  $("send").disabled = blocked || n >= 24 || !$("message").value.trim();
  $("chars").textContent = $("message").value.length + " / 1200";
  $("samples")
    .querySelectorAll("button")
    .forEach((btn) => (btn.disabled = blocked));
  $("waiting").hidden = !busy;
}
function selectKind(next) {
  kind = next;
  for (const id of ["question", "evidence"])
    $(id).setAttribute("aria-pressed", String(id === kind));
  $("message").placeholder =
    kind === "question" ? "What should we check next?" : "Describe what you observed…";
  controls();
}
const clock = (iso) => iso.slice(11, 16) + " UTC";
const speaker = { question: "Question", handoff: "Shift handoff", update: "Stakeholder update" };
function render() {
  const { demo, phase, turns } = state;
  $("phase").value = phase;
  $("mode").textContent = demo ? "Demo · scripted replies" : "Workers AI · Llama 3.3";
  $("info").textContent =
    (demo ? "Local demo uses scripted replies. " : "AI suggestions require human review. ") +
    "History expires after 24 hours without changes. This browser stores your incident key.";
  $("intro").hidden = !!turns.length;
  $("count").textContent = turns.length + " / 24 turns";
  $("timeline").replaceChildren();
  $("log").replaceChildren();
  let total = 0;
  for (const t of turns) {
    const isNote = t.kind === "evidence";
    const ref = isNote ? "E" + ++total : "";
    const msg = el("article", "", "user");
    msg.id = ref || "turn-" + $("log").childElementCount;
    msg.append(el("small", (ref || speaker[t.kind]) + "  ·  " + clock(t.at)), el("p", t.text));
    if (isNote) {
      const note = el("button", "", "note");
      note.append(el("small", ref + "  /  " + clock(t.at)), el("span", t.text));
      note.onclick = () => {
        msg.scrollIntoView({ block: "nearest" });
        msg.tabIndex = -1;
        msg.focus({ preventScroll: true });
      };
      $("timeline").append(note);
    }
    const reply = el("article", "", "assistant");
    const copy = el("button", "Copy", "copy");
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(t.answer);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Select text to copy";
      }
      setTimeout(() => (copy.textContent = "Copy"), 1800);
    };
    reply.append(
      copy,
      el("small", demo ? "Desk  /  Demo" : "Desk  /  Llama 3.3"),
      el("p", t.answer),
    );
    $("log").append(msg, reply);
  }
  $("total").textContent = total;
  if (!total)
    $("timeline").append(
      el(
        "p",
        "Observations you add will appear here with a time and reference number. Questions stay in the chat.",
      ),
    );
  if (turns.length >= 24) notice("Turn limit reached. Export your notes and start a new incident.");
  $("stream").scrollTop = $("stream").scrollHeight;
}

function notice(message) {
  $("notice").hidden = !message;
  $("notice").textContent = message;
}
async function run(method = "GET", body = {}) {
  if (busy) return;
  busy = true;
  notice("");
  controls();
  if (method === "POST") $("stream").scrollTop = $("stream").scrollHeight;
  try {
    if (localStorage.getItem(storageKey) !== key)
      throw Error("Incident changed in another tab. Reload this page.");
    const res = await fetch("/api/incident", {
      method,
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify({ ...body, version: state.version }),
    });
    const data = await res.json();
    if (!res.ok) throw Error(data.error || "Request failed. Reload this page.");
    state = data;
    if (method === "DELETE") {
      key = crypto.randomUUID();
      localStorage.setItem(storageKey, key);
      $("message").value = "";
    }
    if (method === "POST" && ["question", "evidence"].includes(body.kind)) $("message").value = "";
    if (!state.turns.length) selectKind("evidence");
    $("waiting").hidden = true;
    render();
  } catch (err) {
    if (state) $("phase").value = state.phase;
    else $("mode").textContent = "Offline · reload to retry";
    notice(err.message || "Connection failed. Please reload.");
  } finally {
    busy = false;
    controls();
  }
}

$("composer").onsubmit = async (event) => {
  event.preventDefault();
  if ($("send").disabled) return;
  await run("POST", { kind, text: $("message").value });
  $("message").focus();
};
$("message").oninput = controls;
$("message").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
};
for (const id of ["evidence", "question"])
  $(id).onclick = () => {
    selectKind(id);
    $("message").focus();
  };
for (const id of ["handoff", "update"]) $(id).onclick = () => run("POST", { kind: id });
$("phase").onchange = () => run("PATCH", { phase: $("phase").value });
$("reset").onclick = () => $("confirm").showModal();
$("cancel").onclick = () => $("confirm").close();
$("clear").onclick = () => {
  $("confirm").close();
  run("DELETE");
};
$("export").onclick = () => {
  let count = 0;
  const lines = state.turns.map((t) =>
    [
      t.at + " · " + (t.kind === "evidence" ? "E" + ++count : speaker[t.kind]),
      t.text,
      "",
      state.demo ? "Scripted demo reply" : "AI suggestion (review required)",
      t.answer,
    ].join("\n"),
  );
  const text = ["Incident Desk · " + state.phase, ...lines].join("\n\n---\n\n");
  const a = el("a", "");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = "incident-" + new Date().toISOString().slice(0, 10) + ".txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
run();
