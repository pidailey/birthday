import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__contact_check",
  entry:"checkContactStamps",
  title:"Contact stamp check",
  label:"Actual rotated contact stamp check:"
});
