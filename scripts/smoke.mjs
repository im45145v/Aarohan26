const origin = process.env.SMOKE_ORIGIN;
if (!origin) {
  console.error("Set SMOKE_ORIGIN to the staging HTTPS origin.");
  process.exit(1);
}
if (!/^https:\/\//.test(origin) && !/^http:\/\/127\.0\.0\.1(?::\d+)?/.test(origin)) {
  console.error("Refuse smoke test outside HTTPS or loopback.");
  process.exit(1);
}

const routes = ["/", "/events", "/scores", "/map", "/offline", "/me/tickets"];
let failed = false;
for (const route of routes) {
  try {
    const response = await fetch(`${origin.replace(/\/$/, "")}${route}`, {
      redirect: "follow",
      headers: { "accept": "text/html" },
    });
    console.log(JSON.stringify({ route, status: response.status, ok: response.ok }));
    if (!response.ok) failed = true;
  } catch {
    console.log(JSON.stringify({ route, status: 0, ok: false }));
    failed = true;
  }
}
const health = await fetch(`${origin.replace(/\/$/, "")}/api/health`);
const healthBody = await health.text();
console.log(JSON.stringify({ route: "/api/health", status: health.status, ok: health.ok }));
if (!health.ok) failed = true;
if (!healthBody.includes('"ok":true')) failed = true;
if (failed) process.exit(1);
