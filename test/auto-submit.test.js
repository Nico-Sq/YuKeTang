const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { chooseOptions, inspectQuestion, watchAutoSubmit } = require('../src/auto-submit');

test('chooses one single answer or two to three distinct multiple answers', () => {
  assert.deepEqual(chooseOptions({ type: 'single', options: ['A', 'B', 'C', 'D'], selected: [] }, () => 0.5), ['C']);
  const picks = chooseOptions({ type: 'multiple', options: ['A', 'B', 'C', 'D'], selected: [] }, () => 0.9);
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks).size, 3);
});

test('submits an unanswered single or multiple choice question once', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const type of ['单选题', '多选题']) {
      const page = await browser.newPage();
      const url = `https://www.yuketang.cn/lesson/fullscreen/v3/demo/exercise/${type === '单选题' ? 13 : 16}`;
      await page.route(url, (route) => route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><meta charset="utf-8"></head><body><section id="card">
          <header>${type === '单选题' ? '' : `<span>${type}</span>`}<span id="status">倒计时 00:05</span></header>
          <div id="options">${['A', 'B', 'C', 'D'].map((letter) => `<div class="option" style="background:rgb(150,150,150);width:50px;height:50px;border-radius:${type === '单选题' ? '50%' : '0'}">${letter}</div>`).join('')}</div>
          <div class="footer"><button id="submit"><span>提交答案</span></button></div></section>
          <script>
            window.submitCount = 0;
            document.querySelectorAll('.option').forEach((option) => option.onclick = () => {
              if ('${type}' === '单选题') document.querySelectorAll('.option').forEach((other) => other.style.background = 'rgb(150,150,150)');
              option.style.background = option.style.background.includes('80, 150, 248') ? 'rgb(150,150,150)' : 'rgb(80,150,248)';
            });
            document.querySelector('#submit').onclick = () => {
              window.submitCount++;
              window.selectedCount = [...document.querySelectorAll('.option')].filter((option) => option.style.background.includes('80, 150, 248')).length;
              document.querySelector('#status').textContent = '已完成';
              document.querySelector('#submit').remove();
            };
          </script></body></html>`,
      }));
      await page.goto(url);
      const initial = await inspectQuestion(page);
      assert.equal(initial?.type, type === '单选题' ? 'single' : 'multiple');
      assert.equal(initial?.remaining, 5);
      watchAutoSubmit(page, () => {});
      await page.waitForFunction(() => window.submitCount === 1, null, { timeout: 5000 });
      const result = await page.evaluate(() => ({ submissions: window.submitCount, choices: window.selectedCount }));
      assert.equal(result.submissions, 1);
      assert.ok(type === '单选题' ? result.choices === 1 : result.choices === 2 || result.choices === 3);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('does not touch a completed question', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const url = 'https://www.yuketang.cn/lesson/fullscreen/v3/demo/exercise/20';
    await page.route(url, (route) => route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html><head><meta charset="utf-8"></head><body><div>单选题</div><div>已完成</div><div onclick="window.clicks++">A</div><script>window.clicks=0</script></body></html>',
    }));
    await page.goto(url);
    assert.equal(await inspectQuestion(page), null);
    watchAutoSubmit(page, () => {});
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => window.clicks), 0);
    await page.close();
  } finally {
    await browser.close();
  }
});

test('opens the active exercise after a new question event', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const lessonUrl = 'https://www.yuketang.cn/lesson/fullscreen/v3/demo';
    const exerciseUrl = `${lessonUrl}/exercise/25`;
    await page.route(lessonUrl, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
      `<!doctype html><html><head><meta charset="utf-8"></head><body><div style="width:200px" onclick="location.href='${exerciseUrl}'"><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" width="100"><div>正在放映</div></div><div style="position:fixed;inset:0;background:transparent"></div></body></html>`,
    }));
    await page.route(exerciseUrl, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body:
      `<!doctype html><html><head><meta charset="utf-8"></head><body><section><header><span>单选题</span><span>倒计时 00:05</span></header>${['A', 'B', 'C', 'D'].map((letter) => `<div class="option" onclick="this.style.background='rgb(80,150,248)'" style="background:rgb(150,150,150);width:50px;height:50px">${letter}</div>`).join('')}<button onclick="window.submits=1;this.remove()">提交答案</button></section><script>window.submits=0</script></body></html>`,
    }));
    await page.goto(lessonUrl);
    const onQuestion = watchAutoSubmit(page, () => {});
    onQuestion();
    await page.waitForURL(exerciseUrl, { timeout: 5000 });
    await page.waitForFunction(() => window.submits === 1, null, { timeout: 5000 });
    await page.close();
  } finally {
    await browser.close();
  }
});
