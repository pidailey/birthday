import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

// Exercise the production code with no real network or player data.
async function load(env) {
  const result = await build({
    configFile: false, logLevel: 'silent',
    define: Object.fromEntries(Object.entries(env).map(([k,v]) => ['import.meta.env.'+k, JSON.stringify(v)])),
    build: {
      write: false, minify: false,
      lib: { entry: fileURLToPath(new URL('../src/monitoring.ts', import.meta.url)),
        formats: ['iife'], name: 'Monitoring' },
      rollupOptions: { external: ['@sentry/browser'], output: { globals: { '@sentry/browser': 'Sentry' } } },
    },
  });
  let options;
  const context = {
    location: { hostname: 'pidailey.github.io', pathname: '/house/' },
    document: { addEventListener() {} },
    Sentry: {
      init(value) { options = value; },
      globalHandlersIntegration() { return {}; },
      startInactiveSpan() { throw Error('offline'); },
      captureException() { throw Error('offline'); },
    },
  };
  runInNewContext([result].flat()[0].output[0].code, context);
  return {options, api:context.Monitoring};
}

test('House telemetry is switchable, isolated and filtered', async () => {
  assert.equal((await load({VITE_SENTRY_DSN: ''})).options, undefined);
  const {options, api} = await load({VITE_SENTRY_TRACE_RATE:'0.05'});
  assert.equal(options.tracesSampleRate, 0.05);
  assert.equal(options.dataCollection.userInfo, false);
  api.timeStartup()();
  api.reportFailure(Error('private'));
  const input = {
    user:{id:'private'}, request:{url:'private'}, breadcrumbs:[{message:'private'}],
    exception:{values:[{type:'TypeError',value:'private',stacktrace:{frames:[
      {filename:'https://private/assets/game.js?private',lineno:5,function:'private'},
    ]}}]},
  };
  const error = options.beforeSend(input);
  assert.equal(error.exception.values[0].stacktrace.frames[0].filename, '/assets/game.js');
  assert(!JSON.stringify(error).includes('private'));
  assert.equal(options.beforeSendTransaction(input),null);
  const trace = options.beforeSendTransaction({...input,transaction:'House startup',
    contexts:{trace:{trace_id:'trace',span_id:'span',data:{name:'private'}}}});
  assert.equal(trace.contexts.trace.trace_id,'trace');
  assert(!JSON.stringify(trace).includes('private'));
});
