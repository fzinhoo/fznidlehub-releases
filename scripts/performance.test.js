'use strict';

const assert = require('assert');
const {
  buildVisualPerformanceScript,
  createSharedFrameScheduler
} = require('../src/extensions/visual-performance');

function createFakeHost() {
  let time = 0;
  let counter = 0;
  const frames = new Map();
  const timers = new Map();

  const host = {
    performance: { now: () => time },
    requestAnimationFrame(callback) {
      const id = ++counter;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id) {
      frames.delete(id);
    },
    setTimeout(callback, delay) {
      const id = ++counter;
      timers.set(id, { callback, at: time + Math.max(0, Number(delay) || 0) });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    }
  };

  const advance = (milliseconds) => {
    time += milliseconds;

    for (const [id, timer] of Array.from(timers.entries())) {
      if (timer.at <= time) {
        timers.delete(id);
        timer.callback();
      }
    }

    const batch = Array.from(frames.entries());
    frames.clear();
    for (const [, callback] of batch) callback(time);
  };

  return { host, advance, frames, timers };
}

{
  const fake = createFakeHost();
  const scheduler = createSharedFrameScheduler(fake.host, 10);
  const calls = [];

  scheduler.request((timestamp) => calls.push(['a', timestamp]));
  scheduler.request((timestamp) => calls.push(['b', timestamp]));
  scheduler.request((timestamp) => calls.push(['c', timestamp]));

  assert.strictEqual(fake.frames.size, 1, 'deve compartilhar um frame nativo');
  fake.advance(1);
  assert.deepStrictEqual(
    calls.map(([name]) => name),
    ['a', 'b', 'c'],
    'todos os callbacks pendentes devem executar no mesmo quadro'
  );
}

{
  const fake = createFakeHost();
  const scheduler = createSharedFrameScheduler(fake.host, 10);
  const calls = [];

  scheduler.request(() => {
    calls.push('first');
    scheduler.request(() => calls.push('second'));
  });

  fake.advance(1);
  assert.deepStrictEqual(calls, ['first']);
  assert.strictEqual(fake.timers.size, 1, 'o próximo quadro deve aguardar o limite');

  fake.advance(100);
  fake.advance(1);
  assert.deepStrictEqual(calls, ['first', 'second']);
}

{
  const fake = createFakeHost();
  const scheduler = createSharedFrameScheduler(fake.host, 5);
  let called = false;
  const id = scheduler.request(() => { called = true; });
  scheduler.cancel(id);
  fake.advance(250);
  assert.strictEqual(called, false, 'cancelAnimationFrame deve cancelar o callback');
}

{
  const source = buildVisualPerformanceScript({
    experimental: false,
    suppressPaint: true,
    pauseDecorativeMedia: true,
    targetFps: 5
  });

  assert.ok(
    source.includes('"suppressPaint":true'),
    'a supressão de pintura deve fazer parte da configuração injetada'
  );
  assert.ok(
    source.includes('data-fzn-paint-suppression'),
    'a injeção deve identificar a folha para remoção segura'
  );
  assert.ok(
    source.includes('"pauseDecorativeMedia":true'),
    'a pausa de vídeos decorativos deve fazer parte do perfil Seguro'
  );
  assert.ok(
    source.includes("addEventListener('play'"),
    'a pausa de mídia deve usar evento, sem observer ou polling'
  );
}

console.log('Verificação concluída: scheduler visual sem starvation.');
