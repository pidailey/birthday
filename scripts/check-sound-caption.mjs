import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__sound_caption_check",
  entry:"checkSoundCaption",
  title:"Sound caption check",
  label:"Actual sound caption check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
