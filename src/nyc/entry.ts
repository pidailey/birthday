import {canOpenCityRoute,gameRouteURL} from "./gate-route.ts";
// Check the lightweight navigation route before loading the 3D city.
if(canOpenCityRoute(location.search))void import("./main.ts");
else location.replace(gameRouteURL(location.href,import.meta.env.BASE_URL,"landing").href);
