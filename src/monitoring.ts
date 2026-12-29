/// <reference types="vite/client" />
import { init, captureException, startInactiveSpan, globalHandlersIntegration } from '@sentry/browser';

const config = import.meta.env;
const rate = Number(config.VITE_SENTRY_TRACE_RATE ?? '0.01');
const dsn = config.VITE_SENTRY_DSN ??
  (location.hostname === 'pidailey.github.io' && location.pathname.startsWith('/house/')
    ? 'https://a4419bd3755bcf82b7e9a364ed184f96@o4512681894608896.ingest.de.sentry.io/4512681945464912'
    : '');

let active = false;
try {
  if (config.PROD && dsn) {
    init({
      dsn,
      dataCollection: { userInfo: false },
      traceLifecycle: "static",
      defaultIntegrations: false,
      integrations: [globalHandlersIntegration()],
      tracesSampleRate: rate >= 0 && rate <= 1 ? rate : 0.01,
      tracePropagationTargets: [],
      sendClientReports: false,
      // Never send player names, PINs, URLs, storage, DOM text or arbitrary error messages.
      beforeSend(event) {
        const error = event.exception?.values?.at(-1);
        const type = /^(Type|Range|Reference|Syntax|URI|Aggregate)?Error$/.test(error?.type ?? '')
          ? error?.type : 'Error';
        const frames = error?.stacktrace?.frames?.slice(-15).map(frame => ({
          filename: frame.filename?.split(/[?#]/)[0].match(/\/assets\/[\w.-]+\.js$/)?.[0] ?? 'game',
          lineno: frame.lineno, colno: frame.colno,
        }));
        return {
          type: event.type, event_id: event.event_id, timestamp: event.timestamp, platform: 'javascript',
          exception: { values: [{ type, value: 'House runtime failure', stacktrace: { frames } }] },
        };
      },
      beforeSendTransaction(event) {
        const trace = event.contexts?.trace;
        if (!trace || event.transaction !== 'House startup') return null;
        return {
          type: 'transaction', transaction: 'House startup', event_id: event.event_id,
          timestamp: event.timestamp, start_timestamp: event.start_timestamp, spans: [],
          contexts: { trace: { trace_id: trace.trace_id, span_id: trace.span_id, op: 'game.start' } },
        };
      },
    });
    active = true;
    document.addEventListener('webglcontextlost', () => reportFailure(new Error('WebGL context lost')), true);
  }
} catch { /* Monitoring must never block startup. */ }

export function reportFailure(error: unknown) {
  try { if (active) captureException(error); } catch { /* best effort */ }
}

export function timeStartup() {
  try {
    const span = active ? startInactiveSpan({ name: 'House startup', op: 'game.start' }) : null;
    return () => { try { span?.end(); } catch { /* best effort */ } };
  } catch { return () => {}; }
}
