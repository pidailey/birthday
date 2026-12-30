import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__hall_accents_check",
  entry:"checkHallAccents",
  title:"Hall lighting check",
  label:"Actual baked auditorium accents check:",
  mobile:"iphone"
});
