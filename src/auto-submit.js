function chooseOptions({ type, options, selected }, random = Math.random) {
  if (type === 'single') return selected.length ? [] : [options[Math.floor(random() * options.length)]];
  const count = 2 + (random() < 0.5 ? 0 : 1);
  const available = options.filter((option) => !selected.includes(option));
  const chosen = [];
  while (selected.length + chosen.length < Math.min(count, options.length) && available.length) {
    chosen.push(available.splice(Math.floor(random() * available.length), 1)[0]);
  }
  return chosen;
}

async function inspectQuestion(page) {
  return page.evaluate(() => {
    if (!/\/lesson\/fullscreen\/v3\/[^/]+\/exercise\/\d+/.test(location.pathname)) return null;
    document.querySelectorAll('[data-ykt-auto]').forEach((element) => element.removeAttribute('data-ykt-auto'));
    const visible = (element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    };
    const elements = [...document.querySelectorAll('body *')].filter(visible);
    const smallest = (matches) => matches.sort((a, b) => a.textContent.length - b.textContent.length || (a.contains(b) ? 1 : b.contains(a) ? -1 : 0))[0];
    const timer = smallest(elements.filter((element) => element.textContent.length < 80 && /倒计时\s*\d{1,2}:\d{2}/.test(element.textContent)));
    const submit = smallest(elements.filter((element) => element.textContent.trim() === '提交答案'));
    if (!timer || !submit) return null;
    const match = timer.textContent.match(/倒计时\s*(\d{1,2}):(\d{2})/);
    if (!match) return null;
    let card = submit;
    while (card && !card.contains(timer)) card = card.parentElement;
    if (!card || card === document.body) return null;
    const cardText = card.textContent;
    let type = cardText.includes('多选题') ? 'multiple' : cardText.includes('单选题') ? 'single' : null;
    let markerRound;
    const options = [];
    const selected = [];
    for (const letter of ['A', 'B', 'C', 'D']) {
      const label = smallest(elements.filter((element) => card.contains(element) && element.textContent.trim() === letter && element.getBoundingClientRect().width < 100));
      if (!label) return null;
      label.setAttribute('data-ykt-auto', `option-${letter}`);
      options.push(letter);
      let current = label;
      for (let depth = 0; depth < 6 && current && card.contains(current); depth++, current = current.parentElement) {
        const style = getComputedStyle(current);
        const box = current.getBoundingClientRect();
        if (markerRound === undefined && box.width >= 30 && box.width <= 100 && Math.abs(box.width - box.height) < box.width * 0.15) {
          markerRound = parseFloat(style.borderTopLeftRadius) > box.width * 0.3;
        }
        const rgb = style.backgroundColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        const blue = rgb && Number(rgb[3]) > Number(rgb[1]) + 35 && Number(rgb[3]) > Number(rgb[2]) + 25;
        const gray = rgb && Number(rgb[1]) >= 70 && Number(rgb[1]) < 200 && Math.abs(Number(rgb[1]) - Number(rgb[2])) < 25 && Math.abs(Number(rgb[2]) - Number(rgb[3])) < 25;
        if (markerRound === undefined && (blue || gray)) markerRound = parseFloat(style.borderTopLeftRadius) > box.width * 0.3;
        if (current.getAttribute('aria-checked') === 'true' || current.getAttribute('aria-selected') === 'true' || blue) {
          selected.push(letter);
          break;
        }
      }
    }
    if (!type && markerRound !== undefined) type = markerRound ? 'single' : 'multiple';
    if (!type) return null;
    submit.setAttribute('data-ykt-auto', 'submit');
    return { type, options, selected, remaining: Number(match[1]) * 60 + Number(match[2]) };
  });
}

async function openActiveQuestion(page, allowUnknownType, openedCards) {
  const target = await page.evaluate((allowUnknownType) => {
    document.querySelectorAll('[data-ykt-auto-active]').forEach((element) => element.removeAttribute('data-ykt-auto-active'));
    const playing = [...document.querySelectorAll('body *')].find((element) => element.textContent.trim() === '正在放映' && element.getBoundingClientRect().width > 0 && ![...element.children].some((child) => child.textContent.trim() === '正在放映'));
    if (!playing) return null;
    let card = playing.parentElement;
    while (card && card !== document.body) {
      const text = card.textContent.trim();
      if (text.length < 500 && /单选题|多选题/.test(text)) break;
      if (allowUnknownType && text.length < 300 && card.querySelector('img, canvas') && card.getBoundingClientRect().width < innerWidth * 0.4) break;
      card = card.parentElement;
    }
    if (!card || card === document.body) return null;
    const link = card.querySelector('a[href*="/exercise/"]')?.href;
    if (link && link === location.href) return null;
    if (!link && /\/exercise\/\d+/.test(location.pathname) && !allowUnknownType) return null;
    card.setAttribute('data-ykt-auto-active', 'true');
    return link || `${card.textContent.trim().slice(0, 120)}:${card.querySelector('img')?.currentSrc || ''}`;
  }, allowUnknownType);
  if (target && !openedCards.has(target)) {
    await page.evaluate(() => {
      const card = document.querySelector('[data-ykt-auto-active="true"]');
      (card.querySelector('img, canvas') || card).click();
    });
    openedCards.add(target);
    return true;
  }
  return false;
}

function watchAutoSubmit(page, log = console.log) {
  const attempted = new Set();
  const openedCards = new Set();
  const reportedErrors = new Set();
  let pendingQuestionUntil = 0;
  let busy = false;
  let lastStatus = '';
  const report = (status) => {
    if (status !== lastStatus) {
      lastStatus = status;
      log(`自动答题状态：${status}`);
    }
  };
  const timer = setInterval(async () => {
    if (busy || page.isClosed()) return;
    if (!page.url().includes('/lesson/fullscreen/v3/')) {
      if (Date.now() < pendingQuestionUntil) report('课堂消息已收到，但当前浏览器页未进入课堂课件页。');
      return;
    }
    busy = true;
    try {
      if (await openActiveQuestion(page, Date.now() < pendingQuestionUntil, openedCards)) log('已尝试打开左侧正在放映的题目卡片。');
      const question = await inspectQuestion(page);
      if (!question) {
        if (Date.now() < pendingQuestionUntil || page.url().includes('/exercise/')) {
          const details = await page.evaluate(() => {
            const text = document.body.innerText;
            return {
              exercise: /\/exercise\/\d+/.test(location.pathname),
              countdown: /倒计时\s*\d{1,2}:\d{2}/.test(text),
              submit: text.includes('提交答案'),
              complete: text.includes('已完成'),
              choice: /单选题|多选题/.test(text),
              options: ['A', 'B', 'C', 'D'].filter((letter) => [...document.querySelectorAll('body *')].some((element) => element.children.length === 0 && element.textContent.trim() === letter)).join(''),
              frames: document.querySelectorAll('iframe').length,
            };
          });
          report(`题页=${details.exercise ? '是' : '否'}，倒计时=${details.countdown ? '有' : '无'}，提交按钮=${details.submit ? '有' : '无'}，已完成=${details.complete ? '是' : '否'}，题型=${details.choice ? '有' : '无'}，文字选项=${details.options || '无'}，iframe=${details.frames}`);
        }
        return;
      }
      report(`已识别${question.type === 'single' ? '单选' : '多选'}题，${question.remaining > 5 ? '等待最后 5 秒' : '进入最后 5 秒'}，已选 ${question.selected.length} 项。`);
      if (question.remaining < 1 || question.remaining > 5) return;
      const key = page.url().split('?')[0];
      if (attempted.has(key)) return;
      const picks = chooseOptions(question);
      for (const letter of picks) {
        const beforeClick = await inspectQuestion(page);
        if (!beforeClick || beforeClick.remaining < 1) return;
        if (beforeClick.selected.includes(letter)) continue;
        await page.locator(`[data-ykt-auto="option-${letter}"]`).click({ timeout: 1000 });
      }
      const current = await inspectQuestion(page);
      if (!current || current.remaining < 1 || current.selected.length < (current.type === 'single' ? 1 : 2)) return;
      attempted.add(key);
      await page.locator('[data-ykt-auto="submit"]').click({ timeout: 1000 });
      log(`已在倒计时最后 5 秒点击${current.type === 'single' ? '单选' : '多选'}题的提交按钮。`);
    } catch (error) {
      const message = error.message.split('\n')[0];
      if (!reportedErrors.has(message)) {
        reportedErrors.add(message);
        log(`自动提交跳过：${message}`);
      }
    } finally {
      busy = false;
    }
  }, 500);
  page.on('close', () => clearInterval(timer));
  return () => { pendingQuestionUntil = Date.now() + 15000; openedCards.clear(); lastStatus = ''; };
}

module.exports = { chooseOptions, inspectQuestion, watchAutoSubmit };
