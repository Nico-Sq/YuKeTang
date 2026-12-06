function reconnectOnClose(page, socket, isCurrent, log = console.log, delay = 5000) {
  const url = page.url();
  socket.on('close', () => {
    if (!isCurrent()) return;
    log('雨课堂课堂消息通道已断开，准备重连。');
    const retry = () => {
      setTimeout(async () => {
        if (!isCurrent() || page.isClosed() || page.url() !== url) return;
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
