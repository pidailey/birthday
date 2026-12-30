import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__draw_metrics_check",
  entry:"checkDrawMetrics",
  title:"Draw metrics check",
  label:"Actual draw metrics check:"
});
