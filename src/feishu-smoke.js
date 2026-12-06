const { existsSync } = require('node:fs');
const { sendFeishuMessage } = require('./feishu');

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');

  const webhook = process.env.FEISHU_BOT_WEBHOOK?.trim();
  if (!webhook) throw new Error('请先在 .env 中设置 FEISHU_BOT_WEBHOOK。');

  await sendFeishuMessage(
    { webhook, secret: process.env.FEISHU_BOT_SECRET?.trim() },
    '雨课堂答题提醒\n飞书通知测试：Webhook 和签名配置可用。'
  );
  console.log('测试消息已发送，请到飞书目标群查看。');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
