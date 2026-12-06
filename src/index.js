const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium } = require('playwright');
const { sendFeishuMessage } = require('./feishu');
const { createQuestionNotifier, parseQuestionEvent } = require('./notifier');
const { watchAutoSubmit } = require('./auto-submit');
const { reconnectOnClose } = require('./reconnect');
const { discoverClasses } = require('./discover');

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');

  const webhook = process.env.FEISHU_BOT_WEBHOOK?.trim();
  if (!webhook) throw new Error('请先在 .env 中设置 FEISHU_BOT_WEBHOOK。');
  if (new URL(webhook).protocol !== 'https:') throw new Error('FEISHU_BOT_WEBHOOK 必须使用 HTTPS。');

  const secret = process.env.FEISHU_BOT_SECRET?.trim();
  const startUrl = process.env.YKT_START_URL?.trim() || 'https://www.yuketang.cn/v2/web/index';
  const headless = process.env.YKT_HEADLESS === 'true';
  const context = await chromium.launchPersistentContext(resolve('.yuketang-profile'), {
    headless,
  });
  const notify = createQuestionNotifier({
    statePath: resolve('notified-problems.json'),
    send: (text) => sendFeishuMessage({ webhook, secret }, text),
  });
  const watchedPages = new Set();

  function watchPage(page) {
    if (watchedPages.has(page)) return;
    watchedPages.add(page);
    const onQuestion = watchAutoSubmit(page);
    let activeSocket;
    page.on('websocket', (socket) => {
      if (!socket.url().includes('/wsapp/')) return;
      activeSocket = socket;
      reconnectOnClose(page, socket, () => activeSocket === socket);
      let frameCount = 0;
      let confirmed = false;
      socket.on('framereceived', ({ payload }) => {
        void (async () => {
          frameCount += 1;
          let summary;
          let op;
          try {
            const frame = JSON.parse(Buffer.isBuffer(payload) ? payload.toString('utf8') : payload);
            op = frame.op;
            summary = `${frame.op ?? '无 op'}；字段：${Object.keys(frame).join(', ')}`;
          } catch {
            summary = `非 JSON；类型：${typeof payload}`;
          }
          if (op === 'hello' && !confirmed) {
            confirmed = true;
            console.log('已接入雨课堂课堂消息通道。');
          }
          if (frameCount <= 10 || summary.includes('problem')) console.log(`收到课堂事件：${summary}`);
          const event = parseQuestionEvent(payload, {
            title: await page.title().catch(() => ''),
            url: page.url(),
            receivedAt: new Date(),
          });
          if (!event) return;

          onQuestion();
          console.log(`发现新题，题目标识：${event.problemId}`);
          try {
            if (await notify(event)) console.log('飞书群提醒已发送。');
          } catch (error) {
            console.error(`飞书群推送失败：${error.message}`);
          }
        })().catch((error) => console.error(`课堂消息处理失败：${error.message}`));
      });
    });
  }

  context.on('page', watchPage);
  for (const page of context.pages()) watchPage(page);

  const courseLogUrl = process.env.YKT_COURSE_LOG_URL?.trim();
  if (courseLogUrl) {
    if (new URL(courseLogUrl).hostname !== 'www.yuketang.cn' && new URL(courseLogUrl).hostname !== 'yuketang.cn') throw new Error('YKT_COURSE_LOG_URL 必须是雨课堂网页地址。');
  }
  const page = context.pages()[0] || await context.newPage();
  await page.goto(courseLogUrl || startUrl, { waitUntil: 'domcontentloaded' });
  if (courseLogUrl) {
    discoverClasses(context, courseLogUrl, console.log, 15000, page);
    console.log('已开始定时查找正在上课的课堂。');
  }
  console.log(headless ? '无界面模式已启动；请确认服务器浏览器已登录并进入正在进行的课堂。' : '请在打开的浏览器中登录雨课堂，并进入正在进行的课堂。');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
