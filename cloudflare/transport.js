import { simulate } from "./simulate.js";
export const reportUrl = "/report.json";
let models;
export async function getEpisode(params) {
  if (!models) {
    const response = await fetch("/models.json");
    if (!response.ok) throw Error("Cannot load trained models");
    models = await response.json();
  }
  return simulate(
    models,
    params.get("policy"),
    params.get("scenario"),
    Number(params.get("volume")),
    Number(params.get("seed")),
  );
}
