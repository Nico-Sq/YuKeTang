const test = require('node:test');
const assert = require('node:assert/strict');
const { sendFeishuMessage, signWebhook } = require('../src/feishu');

test('matches Feishu custom bot signature for a fixed timestamp', () => {
  assert.equal(signWebhook('demo', '1599360473'), 'l1N0gAcBjdwBvGm1xMjOF0XSyaLRpR7tuO5dHfhAYc8=');
});

test('includes Feishu timestamp and signature when a bot secret is configured', async () => {
  let body;
  await sendFeishuMessage(
    { webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/example-token', secret: 'demo' },
    '雨课堂答题提醒',
    {
      now: () => 1599360473000,
      fetchImpl: async (_url, options) => {
        body = JSON.parse(options.body);
        return { ok: true, json: async () => ({ StatusCode: 0 }) };
      },
    }
  );

  assert.equal(body.timestamp, '1599360473');
  assert.equal(body.sign, 'l1N0gAcBjdwBvGm1xMjOF0XSyaLRpR7tuO5dHfhAYc8=');
});

test('posts a plain text message and accepts a successful Feishu response', async () => {
  let request;
  await sendFeishuMessage(
    { webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/example-token' },
    '雨课堂答题提醒',
    {
      fetchImpl: async (url, options) => {
        request = { url, options };
        return { ok: true, json: async () => ({ StatusCode: 0, StatusMessage: 'success' }) };
      },
    }
  );

  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), {
    msg_type: 'text',
    content: { text: '雨课堂答题提醒' },
  });
});

test('reports Feishu rejection without exposing the webhook URL', async () => {
  await assert.rejects(
    sendFeishuMessage(
      { webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/hidden-token' },
      '雨课堂答题提醒',
      { fetchImpl: async () => ({ ok: true, json: async () => ({ code: 19024, msg: 'Key Words Not Found' }) }) }
    ),
    (error) => error.message === 'Feishu rejected message: Key Words Not Found' && !error.message.includes('hidden-token')
  );
});

test('refuses to send the webhook token over an insecure connection', async () => {
  await assert.rejects(
    sendFeishuMessage({ webhook: 'http://open.feishu.cn/hook/hidden-token' }, '提醒'),
    /must use HTTPS/
  );
});
