// Optional external cron caller; no deployment or credentials included.
// Keep the existing endpoint, opt-in contract and single-attempt policy.
const ENDPOINT = 'https://cactusbyte-studios.vercel.app/api/idea-forge/scheduler';
const TIMEOUT_MS = 55000;

export async function invoke(env, transport = fetch) {
  if (env.IDEA_FORGE_SCHEDULER_ENABLED !== 'true' ||
      typeof env.CRON_SECRET !== 'string' || env.CRON_SECRET.length < 32) return false;
  let response;
  try {
    response = await transport(ENDPOINT, {
      headers: { Authorization: 'Bearer ' + env.CRON_SECRET },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    // Never propagate provider error messages, URLs, headers or credentials.
    const category = error?.name === 'TimeoutError' || error?.name === 'AbortError'
      ? 'timeout' : 'transport failure';
    throw new Error(`Scheduler endpoint unavailable (${category})`);
  }
  if (!response.ok) {
    const status = response.status;
    // Do not follow redirects, retry automatically, or expose response content.
    const category = status >= 300 && status < 400 ? 'redirect' :
      status === 401 || status === 403 ? 'authorization or disabled' :
      status === 429 ? 'rate limited' : 'HTTP failure';
    throw new Error(`Scheduler endpoint unavailable (${category}; HTTP ${status})`);
  }
  return true;
}
export default { async scheduled(event, env, ctx) { ctx.waitUntil(invoke(env)); } };
