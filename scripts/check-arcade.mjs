import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__arcade_game_check",
  entry:"checkArcade",
  title:"Arcade room check",
  label:"Native arcade cabinet raycast and room check:",
  timeoutMs:180000,
  mobile:"android"
});
