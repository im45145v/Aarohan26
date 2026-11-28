export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" ||
      process.env.NEXT_PHASE === "phase-production-build" ||
      !process.env.APP_SECRETS_ARN) return;
  const { initializeRuntimeSecrets } = await import("./server/runtime-secrets");
  await initializeRuntimeSecrets(process.env.APP_SECRETS_ARN);
}
