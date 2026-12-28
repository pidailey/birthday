/** Classify actual mobile platforms, not viewport width or a touchscreen PC.
 * User-Agent Client Hints can identify Android in desktop-site mode. Older
 * Safari reports iPad as a touch-capable Mac. The legacy Mobile token remains
 * mobile for other handheld browsers, with no assumption about GPU power. */
export type GraphicsDeviceInfo=Pick<Navigator,"userAgent"|"maxTouchPoints">&{
  platform?:string;
  userAgentData?:{platform?:string};
};
export function graphicsDevice(info:GraphicsDeviceInfo){
  const ua=info.userAgent,platform=info.platform,clientPlatform=info.userAgentData?.platform;
  const apple=/iPhone|iPad|iPod/i.test(ua)||(info.maxTouchPoints>1&&(/Macintosh/.test(ua)||platform==="MacIntel"));
  const android=!apple&&(/Android/i.test(ua)||/^Android$/i.test(clientPlatform??""));
  const mobile=apple||android||/Mobile/i.test(ua);
  return {mobile,apple,android,platform:apple?"ios":android?"and":"pc"} as const;
}
