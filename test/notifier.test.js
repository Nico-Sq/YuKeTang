const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createQuestionNotifier, formatQuestionMessage, parseQuestionEvent } = require('../src/notifier');

test('parses a new classroom question without retaining the frame payload', () => {
  const event = parseQuestionEvent(
    { op: 'unlockproblem', problem: { sid: '1825044262052554379' } },
    { title: '框架编程技术第 6 讲', url: 'https://www.yuketang.cn/lesson/fullscreen/v3/123', receivedAt: new Date('2026-11-23T02:38:26.000Z') }
  );

  assert.deepEqual(event, {
    problemId: '1825044262052554379',
    courseName: '框架编程技术第 6 讲',
    lessonUrl: 'https://www.yuketang.cn/lesson/fullscreen/v3/123',
    detectedAt: new Date('2026-11-23T02:38:26.000Z'),
  });
});

test('preserves large numeric question IDs from raw websocket JSON', () => {
  const event = parseQuestionEvent(
    '{"op":"unlockproblem","problem":{"sid":1825044262052554379}}',
    { title: '课程', url: 'https://yuketang.cn/lesson/1' }
  );

  assert.equal(event.problemId, '1825044262052554379');
});

test('accepts a question ID on the unlock event itself', () => {
  const event = parseQuestionEvent(
    '{"op":"unlockproblem","sid":1825044262052554379,"prob":{}}',
    { title: '课程' }
  );

  assert.equal(event.problemId, '1825044262052554379');
});

test('removes credentials, query parameters, and fragments from the lesson URL', () => {
  const event = parseQuestionEvent(
    { op: 'unlockproblem', problem: { sid: 'q-19' } },
    { url: 'https://user:pass@yuketang.cn/lesson/19?token=secret#session' }
  );

  assert.equal(event.lessonUrl, 'https://yuketang.cn/lesson/19');
});

test('ignores unrelated and malformed classroom frames', () => {
  assert.equal(parseQuestionEvent({ op: 'newdanmu', danmu: 'hello' }, {}), null);
  assert.equal(parseQuestionEvent({ op: 'unlockproblem', problem: {} }, {}), null);
  assert.equal(parseQuestionEvent('{bad json', {}), null);
});

test('formats the lesson metadata into a readable group message', () => {
  const message = formatQuestionMessage({
    problemId: 'q-17',
    courseName: '数据结构',
    lessonUrl: 'https://yuketang.cn/lesson/17',
    detectedAt: new Date('2026-11-23T02:38:26.000Z'),
  });

  assert.match(message, /新课堂习题/);
  assert.match(message, /雨课堂答题提醒/);
  assert.match(message, /课堂：数据结构/);
  assert.match(message, /题目标识：q-17/);
  assert.match(message, /时间：2026\/11\/23 10:38:26/);
  assert.match(message, /题目链接：https:\/\/yuketang\.cn\/lesson\/17/);
});

test('sends each question once and leaves failed deliveries eligible for retry', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ykt-feishu-'));
  const statePath = join(dir, 'sent.json');
  const calls = [];
  const event = { problemId: 'q-18', courseName: '课程', lessonUrl: 'https://yuketang.cn/lesson/18', detectedAt: new Date() };
  try {
    const notify = createQuestionNotifier({
      statePath,
      send: async (message) => calls.push(message),
    });

    assert.equal(await notify(event), true);
    assert.equal(await notify(event), false);
    assert.equal(calls.length, 1);

    const restoredCalls = [];
    const restored = createQuestionNotifier({
      statePath,
      send: async (message) => restoredCalls.push(message),
    });
    assert.equal(await restored(event), false);
    assert.equal(restoredCalls.length, 0);

    let releaseSend;
    const concurrentCalls = [];
    const concurrent = createQuestionNotifier({
      statePath: join(dir, 'concurrent.json'),
      send: (message) => {
        concurrentCalls.push(message);
        return new Promise((resolve) => { releaseSend = resolve; });
      },
    });
    const firstDelivery = concurrent(event);
    assert.equal(await concurrent(event), false);
    releaseSend();
    assert.equal(await firstDelivery, true);
    assert.equal(concurrentCalls.length, 1);

    const retryCalls = [];
    let attempts = 0;
    const retry = createQuestionNotifier({
      statePath: join(dir, 'retry.json'),
      send: async (message) => {
        retryCalls.push(message);
        attempts += 1;
        if (attempts === 1) throw new Error('temporary failure');
      },
    });

    await assert.rejects(retry(event), /temporary failure/);
    assert.equal(await retry(event), true);
    assert.equal(retryCalls.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
