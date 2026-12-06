const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { reconnectOnClose } = require('../src/reconnect');

test('reloads the same classroom page when its current socket closes', async () => {
  const socket = new EventEmitter();
  let reloads = 0;
  let current = true;
  const page = { url: () => '/lesson/1', isClosed: () => false, reload: async () => { reloads++; current = false; } };
  reconnectOnClose(page, socket, () => current, () => {}, 1);
  socket.emit('close');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(reloads, 1);
});

test('keeps retrying while the classroom socket is disconnected', async () => {
  const socket = new EventEmitter();
  let reloads = 0;
  let current = true;
  const page = { url: () => '/lesson/1', isClosed: () => false, reload: async () => {
    reloads++;
    if (reloads === 2) current = false;
    else throw new Error('offline');
  } };
  reconnectOnClose(page, socket, () => current, () => {}, 1);
  socket.emit('close');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(reloads, 2);
});

test('does not reload after navigating away or connecting a newer socket', async () => {
  for (const changed of ['page', 'socket']) {
    const socket = new EventEmitter();
    let url = '/lesson/1';
    let current = true;
    let reloads = 0;
    const page = { url: () => url, isClosed: () => false, reload: async () => { reloads++; } };
    reconnectOnClose(page, socket, () => current, () => {}, 1);
    socket.emit('close');
    if (changed === 'page') url = '/login';
    else current = false;
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(reloads, 0);
  }
});
