# House monitoring

Production builds served from pidailey.github.io/house/ use the house-game public browser DSN. Local development and other hosts default to off. Set VITE_SENTRY_DSN at build time to change projects or set it to an empty string to disable monitoring. Never use a Sentry account token here. Vite embeds these values in the browser bundle.

VITE_SENTRY_TRACE_RATE defaults to 0.01. Set 0 for errors only or 1 for a temporary staging test. Rebuild after changes. Each additional site should use its own project and explicit configuration.

The browser reports uncaught JavaScript errors, unhandled rejections, caught game startup failures and WebGL context loss. Timing covers the main game import and startup after the player completes setup. Only the exception type, generated asset filename, line and column survive error filtering. Messages are replaced with a fixed label. No request bodies, player input, PINs, storage, DOM breadcrumbs, replay, source map uploads or outgoing trace headers. Sentry still receives network requests. Browser blockers may prevent delivery.

To verify a staging build, set the staging DSN and rate 1, build and preview, then enter the game and check for House startup in Traces. In a test session, trigger a synthetic uncaught error and confirm the filtered event in Issues. Restore the default sampling rate before release.
