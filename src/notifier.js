const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname } = require('node:path');

function parseQuestionEvent(frame, page = {}) {
  let data = frame;
  if (Buffer.isBuffer(data)) data = data.toString('utf8');
  if (typeof data === 'string') {
    const exactIds = data.replace(/("sid"\s*:\s*)(\d+)(?=\s*[,}])/g, '$1"$2"');
    try {
      data = JSON.parse(exactIds);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object' || data.op !== 'unlockproblem') return null;

  const rawId = data.problem?.sid ?? data.sid ?? data.prob?.sid;
  if (rawId === undefined || rawId === null || String(rawId).trim() === '') return null;

  return {
    problemId: String(rawId),
    courseName: page.title?.trim() || '雨课堂课堂',
    lessonUrl: sanitizeLessonUrl(page.url),
    detectedAt: page.receivedAt instanceof Date ? page.receivedAt : new Date(),
  };
}

function sanitizeLessonUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
}

function formatQuestionMessage(event) {
  const time = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(event.detectedAt);

  return [
    '雨课堂答题提醒',
    '新课堂习题',
    `课堂：${event.courseName}`,
    `题目标识：${event.problemId}`,
    `时间：${time}`,
    `题目链接：${event.lessonUrl}`,
  ].join('\n');
}

function createQuestionNotifier({ send, statePath }) {
  const delivered = new Set(
    existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : []
  );
  const pending = new Set();

  return async function notify(event) {
    if (!event || delivered.has(event.problemId) || pending.has(event.problemId)) return false;

    pending.add(event.problemId);
    try {
      await send(formatQuestionMessage(event));
      delivered.add(event.problemId);
      mkdirSync(dirname(statePath), { recursive: true });
      writeFileSync(statePath, JSON.stringify([...delivered], null, 2));
      return true;
    } finally {
      pending.delete(event.problemId);
    }
  };
}

module.exports = { createQuestionNotifier, formatQuestionMessage, parseQuestionEvent };
