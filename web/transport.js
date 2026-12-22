// The Python server runs simulations locally. The static build swaps this adapter.
export const reportUrl = "/api/report";
export async function getEpisode(params) {
  const response = await fetch("/api/episode?" + params);
  if (!response.ok) throw Error("Episode request failed: " + response.status);
  return response.json();
}
