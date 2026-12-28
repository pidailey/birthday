/** Pure markup for the in-room Echo hub. Runtime owns live preferences,
 * weather refresh, DOM reconciliation, all input and renderer lifecycle. */
import {audioVolume} from "../audio-model.ts";
import {REFLECTION_OPTIONS,MOBILE_QUALITY_OPTIONS,MOBILE_SCALE_OPTIONS,MOBILE_ANISO_OPTIONS,MOBILE_FPS_OPTIONS,MOBILE_POST_OPTIONS,appleGraphicsHelp,mobilePostHelp} from "../graphics-settings.ts";
import {GRAPHICS_STATUS_MARKUP} from "../graphics-live-status.ts";
type Preferences=Readonly<Record<string,unknown>>;
type Options=readonly (readonly [string,string])[];
type HubWeather={icon:string;temp:number;high:number;low:number;label:string};
type HubIcons={person?:string;bulb:string;cloud:string;tv:string};
type HubLights={room:unknown;desk:unknown;tv:unknown};

export function pad(n:number){return n<10?"0"+n:""+n}

export function ico(p:string,f?:unknown){return'<svg viewBox="0 0 24 24" width="20" height="20" fill="'+(f?"currentColor":"none")+'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+p+"</svg>"}

export function hubTime(d:Date) {
  return d.toLocaleTimeString([], {hour:"numeric", minute:"2-digit", hour12:true}).replace(/\s*[AP]M$/i, "");
}
export function hubDate(d:Date) {
  return d.toLocaleDateString([], {weekday:"short", month:"short", day:"numeric"});
}

export function greet(d:Date){var h=d.getHours();return h<12?"Good morning":h<18?"Good afternoon":"Good evening"}

export function sw(on:unknown,a:string,t:string,s?:string,dis?:unknown){return'<button class="rw'+(dis?" dis":"")+'"'+(dis?" disabled":"")+' data-a="'+a+'"><span><b>'+t+"</b>"+(s?"<small>"+s+"</small>":"")+'</span><i class="sw'+(on?" on":"")+'"></i></button>'}
function tile(a:string,ic:string,t:string,on:unknown,dis?:unknown,status?:string){return'<button class="tl'+(on?" on":"")+(dis?" dis":"")+'"'+(dis?" disabled":"")+' data-a="'+a+'"><em>'+ic+"</em><b>"+t+"</b><small>"+(status || (on?"On":"Off"))+"</small></button>"}
export function card(a:string,ic:string,t:string,s:string,bt:string){return'<div class="cd"><em>'+ic+"</em><b>"+t+"</b><small>"+s+'</small><button data-a="'+a+'">'+bt+"</button></div>"}

function seg(G:Preferences,k:string,t:string,o:Options){
return'<div class="gp"><div class="lbl">'+t+'</div><div class="sg">'+o.map(function(x){return'<button class="'+(String(G[k])===x[0]?"on":"")+'" aria-pressed="'+(String(G[k])===x[0])+'" data-a="g:'+k+":"+x[0]+'">'+x[1]+"</button>"}).join("")+"</div></div>"}

function segA(AVx:Preferences,k:string,t:string,o:Options){return'<div class="gp"><div class="lbl">'+t+'</div><div class="sg">'+o.map(function(x){return'<button class="'+(String(AVx[k])===x[0]?"on":"")+'" data-a="av:'+k+":"+x[0]+'">'+x[1]+"</button>"}).join("")+"</div></div>"}
function swA(AVx:Preferences,k:string,t:string,s:string){return sw(AVx[k],"av:"+k+":"+(AVx[k]?0:1),t,s)}
function sliderA(AVx:Preferences,k:string,t:string){var percent=Math.round(audioVolume(AVx[k])*100);return '<div class="gp"><div class="lbl">'+t+' <span data-av-level="'+k+'">'+percent+'%</span></div><input type="range" min="0" max="100" step="1" data-av-range="'+k+'" aria-label="'+t+'" value="'+percent+'" style="width:100%"></div>'}

export function avPage(AVx:Preferences){
  var P=AVx.plat as string,c3;
  c3="ios"===P?swA(AVx,"hap","Haptic Feedback","Taptic Engine feedback on supported room taps")
    +swA(AVx,"silent","Play Over Silent Switch","Keep sound on when the ringer is muted")
    +sw(false,"av:p3:"+ (AVx.p3?0:1),"Display P3 (protected)","Protected Apple rendering uses standard sRGB SDR. Saved preference retained.",true):"and"===P?swA(AVx,"lowlat","Low-Latency Audio","Faster sound response")
    +swA(AVx,"p3","Vivid Colors (Display P3)","Richer colors on wide-gamut screens"):segA(AVx,"surr","Speaker Layout",[["auto","Auto"],["stereo","Stereo"],["5.1","5.1"],["7.1","7.1"]])
    +segA(AVx,"sr","Sample Rate",[["44","44.1 kHz"],["48","48 kHz"],["96","96 kHz"]])
    +swA(AVx,"hrtf","Headphone Virtualization","Surround-style 3D sound on headphones");
  return'<div class="lt"><div class="col">'
    +sliderA(AVx,"vol","Room volume")
    +sliderA(AVx,"ambienceVol","Ambience")
    +sliderA(AVx,"uiVol","Device UI")
    +sliderA(AVx,"effectsVol","Effects")
    +sliderA(AVx,"mediaVol","Media")
    +swA(AVx,"sfx","Sound Effects","Room, lamp, drawer and TV sounds")
    +swA(AVx,"amb","Ambient Room Sound","Soft night atmosphere outside")
    +swA(AVx,"thunder","Distant Thunder","Optional low storm rolls during heavy rain; off by default")+'</div><div class="col">'
    +swA(AVx,"spatial","Spatial Audio","3D positioned sound around the room")
    +swA(AVx,"hdrb","HDR Highlight Boost","Brighter TV screen on HDR displays")
    +swA(AVx,"capt","Captions","Shown on TV videos when available")+'</div><div class="col"><div class="lbl">'+({ios:"iPhone",and:"Android",pc:"PC"} as Record<string,string>)[P]+' Options</div>'+c3+'<div class="lbl" style="font-size:10.5px;line-height:1.45">Some settings apply after restarting.</div></div></div>'}
export function gfxPage(G:Preferences,mobile=false,apple=false){
  if(mobile)return '<div class="lt"><div class="col">'
    +seg(G,"q","Quality Preset",MOBILE_QUALITY_OPTIONS)
    +seg(G,"res","Render Scale",MOBILE_SCALE_OPTIONS)+'<div class="lbl">Auto and Dynamic Resolution respect device buffer limits. Texture, material and reflection settings are separate.</div></div><div class="col">'
    +seg(G,"an","Texture Sharpness",MOBILE_ANISO_OPTIONS)
    +seg(G,"fps","Frame Rate Limit",MOBILE_FPS_OPTIONS)+'<div class="lbl">30 FPS is the balanced starting limit; select 60 or Max. Phone/video playback may temporarily limit rendering.</div></div><div class="col">'
    +sw(G.drs,"g:drs:"+(G.drs?0:1),"Dynamic Resolution","Reduces live buffer size under measured load")
    +sw(G.meter,"g:meter:"+(G.meter?0:1),"FPS Counter","Shows frames per second on screen")
    +sw(G.md,"g:md:"+(G.md?0:1),"Material Detail","Fabric sheen and polished clearcoat")
    +seg(G,"reflections","Reflections",REFLECTION_OPTIONS)
    +(apple?'<div class="lbl">'+appleGraphicsHelp+'</div>':seg(G,"postfx","Post-processing",MOBILE_POST_OPTIONS)+'<div class="lbl">'+mobilePostHelp+'</div>')
    +'</div>'+GRAPHICS_STATUS_MARKUP.replace("Settings apply locally without reloading.","Settings apply locally; Apple antialiasing requests update on a fresh reload.")+'</div>';

  return'<div class="lt"><div class="col">'
    +seg(G,"q","Quality Preset",[["low","Low"],["med","Medium"],["high","High"],["ultra","Ultra"]])
    +seg(G,"res","Render Scale",[["auto","Auto"],["0.75","75%"],["1","100%"],["1.5","150%"],["2","200%"]])+'<div class="lbl">Auto adapts to screen density and quality. Manual percentages use CSS pixels within the preset’s pixel budget.</div></div><div class="col">'
    +seg(G,"an","Texture Sharpness",[["1","Off"],["2","2×"],["4","4×"],["8","8×"],["16","16×"]])
    +seg(G,"fps","Frame Rate Limit",[["0","Max"],["60","60 FPS"],["30","30 FPS"]])+'</div><div class="col">'
    +sw(G.drs,"g:drs:"+(G.drs?0:1),"Dynamic Resolution","Lowers the Render Scale automatically to keep the frame rate stable")
    +sw(G.meter,"g:meter:"+(G.meter?0:1),"FPS Counter","Shows frames per second on screen")
    +sw(G.md,"g:md:"+(G.md?0:1),"Material Detail","Fabric sheen and polished clearcoat on furniture and floors")
    +seg(G,"reflections","Reflections",REFLECTION_OPTIONS)+'<div class="lbl">Reflections are baked per floor. High requests sharper reflections, contact shading and bloom where supported.</div>'+'</div>'+GRAPHICS_STATUS_MARKUP+'</div>'}

export function hubDashboardMarkup(d:Date,weather:HubWeather|null|undefined,IX:HubIcons,L:HubLights) {
  var scenes = [["morn","Good morning","Warm lights"],["movie","Movie night","Dim lights · TV on"],["bed","Bedtime","Quiet lighting"]];
  var sceneButtons = scenes.map(function(item) {
    return '<button type="button" data-a="scene:'+item[0]+'"><b>'+item[1]+'</b><small>'+item[2]+'</small></button>';
  }).join("");
  return '<div class="hub-home"><header class="hub-heading"><div><div id="hub-date">'+hubDate(d)+'</div><div id="ebig">'+hubTime(d)+'</div></div><div class="hub-greeting"><span class="hub-profile" aria-hidden="true">Z</span><div><span id="hub-greeting">'+greet(d)+'</span><small>Zaina</small></div></div></header>'+
    '<div class="hub-widgets"><section class="hub-widget hub-weather" aria-label="Weather"><h2>Bellerose</h2><div class="hub-temperature">'+(weather?.icon || IX.cloud)+'<strong>'+(weather ? weather.temp+'°' : '—')+'</strong></div><div>'+(weather?.label || 'Weather unavailable')+'</div><small>'+(weather ? 'H '+weather.high+'° · L '+weather.low+'° · Celsius' : 'New York')+'</small></section>'+
    '<section class="hub-widget hub-scenes" aria-label="Scenes"><h2>Scenes</h2>'+sceneButtons+'</section>'+
    '<section class="hub-widget hub-devices" aria-label="Home controls"><h2>Home</h2><div class="hub-controls">'+
    tile("party",IX.person||IX.bulb,"Watch party",false,false)+tile("room",IX.bulb,"Ceiling",L.room,false)+tile("desk",IX.bulb,"Desk lamp",L.desk)+tile("tv",IX.tv,"TV",L.tv)+
    '</div></section></div></div>';
}
