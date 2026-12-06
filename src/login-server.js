const { existsSync, chmodSync, unlinkSync } = require('node:fs');
const { resolve } = require('node:path');
const { chromium } = require('playwright');

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const context = await chromium.launchPersistentContext(resolve('.yuketang-profile'), { headless: true });
  const page = context.pages()[0] || await context.newPage();
  const screenshot = resolve('login-qr.png');
  await page.goto('https://www.yuketang.cn/v2/web/index', { waitUntil: 'domcontentloaded' });
  console.log('请从服务器取回 login-qr.png，用学生微信扫描其中的登录二维码。');
  const timer = setInterval(async () => {
    try {
      if (await page.getByText('我听的课', { exact: true }).count()) {
        clearInterval(timer);
        if (existsSync(screenshot)) unlinkSync(screenshot);
        console.log('服务器浏览器已登录学生账号，登录状态已保存。');
        await context.close();
        return;
      }
      await page.screenshot({ path: screenshot });
      chmodSync(screenshot, 0o600);
    } catch (error) {
      console.error(`登录引导失败：${error.message}`);
    }
  }, 5000);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
