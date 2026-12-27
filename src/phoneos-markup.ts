// Static phone presentation only. App lifecycle, navigation and privacy remain in phoneos.ts.
export const CH = '<svg class="ch" viewBox="0 0 8 14"><path d="M1.5 1.5L7 7l-5.5 5.5"/></svg>';
export const CHL = '<svg viewBox="0 0 12 20"><path d="M10 2L2.5 10 10 18"/></svg>';

export const LET = ["", "ABC", "DEF", "GHI", "JKL", "MNO", "PQRS", "TUV", "WXYZ"];

export const SVG = (p: string, x?: string) => `<svg viewBox="0 0 24 24" ${x || ""}>${p}</svg>`;
const ICO: Record<string,string> = {
  air: '<path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z" fill="#fff" stroke="none"/>',
  wifi: '<path d="M2 9a14 14 0 0 1 20 0M5 12.5a9.5 9.5 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1" fill="#fff"/>',
  bt: '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>',
  cell: '<path d="M4 20v-3M9 20v-7M14 20V9M19 20V4"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  snd: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.3M12 19.2v2.3M2.5 12h2.3M19.2 12h2.3M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"/>',
  img: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="M4 17l5-4.5 4 3 3-2.5 4 3.5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  bat: '<rect x="3" y="7.5" width="16" height="9" rx="2.5"/><path d="M21 10.5v3"/>',
  hand: '<path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12l1.5-1.5a1.5 1.5 0 0 1 2.2 2L16 17a5 5 0 0 1-4 2.5H11A5 5 0 0 1 7 17.5L4.5 13a1.5 1.5 0 0 1 2.5-1.6z"/>',
  gen: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5l3 2"/>',
  cc: '<path d="M4 8h10M18 8h2M4 16h2M10 16h10"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>',
  home: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  acc: '<circle cx="12" cy="5" r="1.8"/><path d="M5 8.5h14M12 8.5V14M9 21l3-7 3 7"/>',
  st: '<path d="M7 3h10v4l-4 5 4 5v4H7v-4l4-5-4-5z"/>',
};
const sico = (k: string) => `<svg viewBox="0 0 24 24">${ICO[k]}</svg>`;

export const row = (col: string, ic: string|0, lbl: string, val?: string, go?: string|0, extra?: string) => `<div class="sr ${ic ? "ic1" : ""}" ${go ? `data-go="${go}" role="button" tabindex="0"` : ""}>${ic ? `<i class="si" style="background:${col}">${sico(ic)}</i>` : ""}<span>${lbl}</span>${extra || `<em>${val || ""}</em>`}${go ? CH : ""}</div>`;
export const grp = (rows: string[]) => `<div class="sg">${rows.join("")}</div>`;
export const swt = (on: boolean|number) => `<div class="sw ${on ? "on" : ""}" role="switch" tabindex="0" aria-checked="${!!on}"></div>`;

export const PAGES = [["instructions", "home", "house-map", "calendar", "photos", "camera", "maps", "weather", "clock", "settings", "youtube", "netflix", "shorts", "radio", "calculator", "news", "wikipedia", "markets", "room"], ["space", "timer", "tictactoe", "memory", "twitch", "pets", "jokes"]], DOCK = ["phone", "safari", "messages", "music"];

type AppHandler = (container: HTMLElement) => unknown;
type Register = (id: string, name: string, background: string, icon: string, handler: AppHandler|null, iconClass?: string) => void;
type NativeHandlers = Record<"phoneApp" | "messagesApp" | "safariApp" | "musicApp" | "cameraApp" | "settingsApp" | "clockApp" | "calendarApp" | "instructionsApp" | "houseMapApp" | "homeApp" | "youtubeApp" | "shortsApp" | "radioApp" | "netflixApp", AppHandler>;
export function registerNativePhoneApps(N: Register, { phoneApp, messagesApp, safariApp, musicApp, cameraApp, settingsApp, clockApp, calendarApp, instructionsApp, houseMapApp, homeApp, youtubeApp, shortsApp, radioApp, netflixApp }: NativeHandlers): void {
  N("phone", "Phone", "linear-gradient(#5bf675,#0ab53a)", SVG('<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/>'), phoneApp);
  N("messages", "Messages", "linear-gradient(#5bf675,#0ab53a)", SVG('<path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6-.2 1.2-.8 2.4-1.6 3.3 1.8-.1 3.4-.8 4.6-1.7.8.2 1.7.4 2.6.4 5.5 0 10-3.6 10-8s-4.5-8-10-8z"/>'), messagesApp);
  N("safari", "Safari", "linear-gradient(#fff,#dfe6f2)", SVG('<circle cx="12" cy="12" r="10" fill="#1d8bff"/><path d="M16.2 7.8l-2.6 5.8-5.8 2.6 2.6-5.8z" fill="#fff"/><path d="M16.2 7.8l-2.6 5.8-3-3z" fill="#ff3b30"/>'), safariApp);
  N("music", "Music", "linear-gradient(#ff6b81,#fa2d48)", SVG('<path d="M19 3v12.5a3.5 3.5 0 1 1-2-3.16V6.3L10 7.7v10.8a3.5 3.5 0 1 1-2-3.16V5z"/>'), musicApp);
  N("camera", "Camera", "linear-gradient(#dcdce0,#8d8d94)", SVG('<path fill="#1c1c1e" fill-rule="evenodd" d="M9 4L7.4 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.4L15 4zm3 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>'), cameraApp);
  N("settings", "Settings", "linear-gradient(#c3c5cc,#8a8d94)", SVG('<path fill="#2c2c2e" fill-rule="evenodd" d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.4 7.4 0 0 0-1.7-1L14.9 3h-4l-.4 3a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1c.5.4 1.1.7 1.7 1l.4 3h4l.4-3c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.4zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/>'), settingsApp);
  N("clock", "Clock", "#000", "", clockApp, "clk");
  N("calendar", "Calendar", "#fff", "", calendarApp, "cal");
  N("instructions","Instructions","linear-gradient(150deg,#58caff,#1857de)",SVG('<path fill="white" d="M3 4h8v16H3zm10 0h8v16h-8z"/>'),instructionsApp);
  N("house-map","House Map","linear-gradient(145deg,#1b5268,#172c48)",SVG('<path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z" fill="none" stroke="white" stroke-width="1.6"/><path d="M9 3v16m6-14v16" stroke="white" stroke-width="1.2"/>'),houseMapApp);
  N("home","Home","#161616",SVG('<path fill="white" d="M2 11 12 2l10 9v10h-7v-7H9v7H2z"/>'),homeApp);
  N("youtube", "YouTube", "#fff", '<svg viewBox="0 0 24 24" style="width:66%;height:66%"><rect x="1" y="5" width="22" height="14" rx="4" fill="#f00"/><path d="M10 9v6l5-3z" fill="#fff"/></svg>', youtubeApp);
  N("shorts", "Shorts", "linear-gradient(#ff4e50,#c4002b)", '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="4"/><path d="M10.5 9v6l4.5-3z" fill="#fff"/></svg>', shortsApp);
  N("radio", "Radio", "linear-gradient(#7f5af0,#3b2bb5)", '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="2.2" fill="#fff"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/></svg>', radioApp);
  N("netflix", "Netflix", "#000", '<b style="color:#e50914;font-size:30u;font-weight:900">N</b>', netflixApp);
  N("room", "Room", "linear-gradient(#ff8fb4,#e2487f)", '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="width:62%;height:62%"><path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>', null);
}
