const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { findLiveClassroom, discoverClasses } = require('../src/discover');

test('finds and opens the current classroom from the student log', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext();
    const logUrl = 'https://www.yuketang.cn/v2/web/studentLog/33890348';
    const lessonUrl = 'https://www.yuketang.cn/lesson/fullscreen/v3/1834865973585395584';
    await context.route(logUrl, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
      `<h1>学习日志</h1><div onclick="window.open('${lessonUrl}')"><span>课堂</span><b>测试课堂</b><span><i></i>正在上课</span></div>` }));
    await context.route(lessonUrl, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '课堂' }));
    const page = await context.newPage();
    await page.goto(logUrl);
    assert.match(await findLiveClassroom(page), /测试课堂/);
    const stop = discoverClasses(context, logUrl, () => {}, 2000, page);
    await new Promise((resolve) => setTimeout(resolve, 5500));
    stop();
    assert.equal(page.isClosed(), false);
    assert.equal(page.url(), logUrl);
    assert.ok(context.pages().some((candidate) => candidate.url() === lessonUrl));
    assert.equal(context.pages().filter((candidate) => candidate.url() === lessonUrl).length, 1);
  } finally {
    await browser.close();
  }
});

test('opens a new live session even while the previous session tab remains open', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext();
    const logUrl = 'https://www.yuketang.cn/v2/web/studentLog/33890348';
    let session = 1;
    await context.route(logUrl, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
      `<h1>学习日志</h1><div onclick="window.open('https://www.yuketang.cn/lesson/fullscreen/v3/${session}')"><span>课堂</span><b>第 ${session} 次课</b><span>正在上课</span></div>` }));
    await context.route(/\/lesson\/fullscreen\/v3\//, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '课堂' }));
    const page = await context.newPage();
    const stop = discoverClasses(context, logUrl, () => {}, 1500, page);
    await new Promise((resolve) => setTimeout(resolve, 3300));
    session = 2;
    await new Promise((resolve) => setTimeout(resolve, 6500));
    stop();
    assert.ok(context.pages().some((candidate) => candidate.url().endsWith('/v3/1')));
    assert.ok(context.pages().some((candidate) => candidate.url().endsWith('/v3/2')));
  } finally {
    await browser.close();
  }
});
