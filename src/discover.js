async function findLiveClassroom(page) {
  return page.evaluate(() => {
    const status = [...document.querySelectorAll('body *')].find((el) =>
      el.textContent.trim() === '正在上课' && ![...el.children].some((child) => child.textContent.trim() === '正在上课'));
    if (!status) return false;
    let card = status.parentElement;
    while (card && card !== document.body && !card.textContent.includes('课堂')) card = card.parentElement;
    if (!card || card === document.body) return false;
    card.setAttribute('data-ykt-live-classroom', 'true');
    return true;
  });
}

function discoverClasses(context, logUrl, log = console.log, interval = 15000, monitorPage = null) {
  const visited = new Map();
  let busy = false;
  let lastStatus = '';
  const report = (status) => {
    if (status !== lastStatus) {
      lastStatus = status;
      log(`课堂查找状态：${status}`);
    }
  };
  async function check() {
    if (busy) return;
    busy = true;
    let page;
    try {
      page = monitorPage && !monitorPage.isClosed() && monitorPage.url().includes('/studentLog/') ? monitorPage : await context.newPage();
      await page.goto(logUrl, { waitUntil: 'domcontentloaded' });
      await page.getByText('学习日志', { exact: true }).waitFor({ timeout: 10000 });
      await page.waitForTimeout(1500);
      if (!await findLiveClassroom(page)) {
        report('学习日志已打开，暂无“正在上课”的记录。');
        return;
      }
      const existing = context.pages().find((candidate) => candidate !== page && /\/lesson\/fullscreen\/v3\/\d+/.test(candidate.url()) && !candidate.isClosed());
      if (existing) {
        const id = existing.url().match(/\/lesson\/fullscreen\/v3\/(\d+)/)[1];
        if (!visited.has(id)) {
          visited.set(id, existing);
          log(`已找到正在监听的课堂：${id}`);
        }
        report('实时课堂页面已打开，正在监听课堂消息。');
        return;
      }
      report('发现“正在上课”的记录，正在进入。');
      const before = new Set(context.pages());
      await page.locator('[data-ykt-live-classroom="true"]').click({ timeout: 3000 });
      await page.waitForTimeout(1000);
      const opened = context.pages().find((candidate) => !before.has(candidate));
      if (opened) await opened.waitForURL(/\/lesson\/fullscreen\/v3\//, { timeout: 10000 }).catch(() => {});
      const classroom = context.pages().find((candidate) => candidate !== page && /\/lesson\/fullscreen\/v3\/\d+/.test(candidate.url())) || opened || page;
      if (!/\/lesson\/fullscreen\/v3\/\d+/.test(classroom.url())) {
        report('已点击课堂记录，等待实时课堂页面加载。');
        return;
      }
      const id = classroom.url().match(/\/lesson\/fullscreen\/v3\/(\d+)/)[1];
      if (visited.has(id) && !visited.get(id).isClosed()) {
        if (classroom !== page) await classroom.close();
        return;
      }
      visited.set(id, classroom);
      report('已进入实时课堂，等待课堂消息通道。');
      log(`自动进入正在上课的课堂：${id}`);
      if (classroom === page) page = null;
    } catch (error) {
      report(`查找失败：${error.message.split('\n')[0]}`);
    } finally {
      if (page && page !== monitorPage && !page.isClosed()) await page.close();
      busy = false;
    }
  }
  void check();
  const timer = setInterval(() => void check(), interval);
  return () => clearInterval(timer);
}

module.exports = { findLiveClassroom, discoverClasses };
