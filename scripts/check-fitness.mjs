import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__fitness_game_check",
  entry:"checkFitness",
  title:"Fitness room check",
  label:"Native fitness cabinet raycast and room check:",
  timeoutMs:180000,
  mobile:"android"
});
