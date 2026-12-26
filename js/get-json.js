/** Downloads a JSON file. Gives up after 20 seconds, so a bad connection shows "Try again" and not an endless wait. */
export async function getJson(url) {
  let response;
  try {
    response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout?.(20000) });
  } catch (error) {
    throw new Error(`Could not load ${url} (${error.message})`);
  }
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  return response.json();
}
