import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__chess_game_check",
  entry:"checkChessLounge",
  title:"Chess lounge check",
  label:"Actual seated chess raycast and native room check:",
  mobile:"android"
});
