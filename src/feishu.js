const { createHmac } = require('node:crypto');

function signWebhook(secret, timestamp) {
  return createHmac('sha256', `${timestamp}\n${secret}`).digest('base64');
}

async function sendFeishuMessage({ webhook, secret }, text, { fetchImpl = fetch, now = Date.now } = {}) {
  if (new URL(webhook).protocol !== 'https:') {
    throw new Error('Feishu webhook must use HTTPS');
  }

  const body = { msg_type: 'text', content: { text } };
  if (secret) {
    const timestamp = String(Math.floor(now() / 1000));
    body.timestamp = timestamp;
    body.sign = signWebhook(secret, timestamp);
  }

  const response = await fetchImpl(webhook, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Feishu webhook returned HTTP ${response.status}`);

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('Feishu webhook returned an invalid response');
  }

  const code = result.code ?? result.StatusCode;
  if (code !== undefined && code !== 0) {
    throw new Error(`Feishu rejected message: ${result.msg || result.StatusMessage || code}`);
  }
}

module.exports = { sendFeishuMessage, signWebhook };
