function reconnectOnClose(page, socket, isCurrent, log = console.log, delay = 5000, idleMs = 300000, checkMs = 30000) {
  const url = page.url();
  const lesson = url.match(/\/lesson\/fullscreen\/v3\/(\d+)/)?.[1];
  const sameLesson = () => lesson ? page.url().includes(`/lesson/fullscreen/v3/${lesson}`) : page.url() === url;
  let lastFrameAt = Date.now();
  socket.on('framereceived', () => { lastFrameAt = Date.now(); });
  const health = setInterval(() => {
    if (!isCurrent() || page.isClosed() || !sameLesson()) {
      clearInterval(health);
      return;
    }
    if (Date.now() - lastFrameAt < idleMs) return;
    lastFrameAt = Date.now();
    log('课堂消息通道长时间没有收到消息，正在刷新课堂页面以恢复监听。');
    page.reload({ waitUntil: 'domcontentloaded' }).catch((error) => log(`课堂页面重连失败：${error.message}`));
  }, checkMs);
  health.unref?.();
  page.on?.('close', () => clearInterval(health));
  socket.on('close', () => {
    clearInterval(health);
    if (!isCurrent()) return;
    log('雨课堂课堂消息通道已断开，准备重连。');
    const retry = () => {
      setTimeout(async () => {
        if (!isCurrent() || page.isClosed() || !sameLesson()) return;
        try {
          await page.reload({ waitUntil: 'domcontentloaded' });
        } catch (error) {
          log(`课堂页面重连失败：${error.message}`);
        }
        retry();
      }, delay).unref?.();
    };
    retry();
  });
}

module.exports = { reconnectOnClose };
