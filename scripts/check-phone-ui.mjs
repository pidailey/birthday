import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__phone_ui_check",
  entry:"checkPhoneUI",
  title:"Phone UI check",
  label:"Actual phone UI check:",
  mobile:"android"
});
