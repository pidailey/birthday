import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__library_game_check",
  entry:"checkLibraryDraughts",
  title:"Library draughts check",
  label:"Actual seated draughts raycast check:"
});
