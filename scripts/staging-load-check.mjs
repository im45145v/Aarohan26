const origin = process.env.LOAD_CHECK_ORIGIN;
if (!origin) {
  console.error("Set LOAD_CHECK_ORIGIN to a staging HTTPS origin.");
  process.exit(1);
}
if (!/^https:\/\//.test(origin)) {
  console.error("Refuse load checks outside an HTTPS staging origin.");
  process.exit(1);
}

const users = Number.parseInt(process.env.LOAD_CHECK_USERS ?? "300", 10);
const concurrency = Number.parseInt(process.env.LOAD_CHECK_CONCURRENCY ?? "25", 10);
if (!Number.isInteger(users) || users < 1 || users > 5000) {
  console.error("LOAD_CHECK_USERS must be an integer between 1 and 5000.");
  process.exit(1);
}
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 100) {
  console.error("LOAD_CHECK_CONCURRENCY must be an integer between 1 and 100.");
  process.exit(1);
}

const endpoint = `${origin.replace(/\/$/, "")}/api/catalog`;
let completed = 0;
let failed = 0;
let totalMs = 0;
let maxMs = 0;

async function one() {
  const start = performance.now();
  try {
    const response = await fetch(endpoint, { headers: { "accept": "application/json" } });
    if (!response.ok) failed++;
  } catch {
    failed++;
  } finally {
    const elapsed = performance.now() - start;
    totalMs += elapsed;
    maxMs = Math.max(maxMs, elapsed);
    completed++;
  }
}

const queue = Array.from({ length: users }, () => one);
const workers = Array.from({ length: concurrency }, async () => {
  while (queue.length) await queue.shift()?.();
});
await Promise.all(workers);

const averageMs = completed ? Math.round(totalMs / completed) : 0;
console.log(JSON.stringify({
  endpoint,
  users,
  concurrency,
  completed,
  failed,
  averageMs,
  maxMs: Math.round(maxMs),
}, null, 2));
if (failed) process.exit(1);
