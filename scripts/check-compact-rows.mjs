import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__compact_rows_check",
  entry:"checkCompactRows",
  title:"Compact rows check",
  label:"Actual compact row pixel equality check:"
});
