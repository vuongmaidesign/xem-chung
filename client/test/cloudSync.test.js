import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { CloudRoomSync } from '../src/services/cloudSync.js';
import { resolveRealtimeConfig } from '../src/services/realtimeConfig.js';
import { parseYouTubeVideo } from '../src/services/youtubeVideo.js';

const waitFor = async (predicate, label = 'room update', timeout = 2000) => {
  const deadline = Date.now() + timeout;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${label}`);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

function createBroker() {
  const clients = new Set();
  return () => {
    const client = new EventEmitter();
    client.connected = false;
    client.subscribe = (topic, options, done) => {
      client.topic = topic;
      queueMicrotask(() => done(null, [{ qos: 1 }]));
    };
    client.publish = (topic, payload) => {
      for (const subscriber of clients) {
        if (subscriber.connected && subscriber.topic === topic) {
          queueMicrotask(() => subscriber.emit('message', topic, Buffer.from(payload)));
        }
      }
    };
    client.end = () => {
      client.connected = false;
      clients.delete(client);
      client.emit('close');
    };
    clients.add(client);
    setTimeout(() => { client.connected = true; client.emit('connect'); }, 0);
    return client;
  };
}

function createRoom(t, connect, roomId = 'test', id = 'user', characterId = 'classic') {
  const room = new CloudRoomSync({ roomId, myUser: { id, nickname: id, avatar: '🍿', characterId },
    connect, discoveryMs: 35, heartbeatMs: 50, peerTimeoutMs: 500 });
  room.on('room-state', state => { room.observed = state; });
  room.on('heartbeat-sync', playback => { room.heartbeat = playback; });
  t.after(() => room.disconnect());
  return room;
}

test('GitHub Pages uses MQTT; configured backends and LAN use Socket.IO', () => {
  const pages = { hostname: 'vuongmaidesign.github.io', origin: 'https://vuongmaidesign.github.io' };
  assert.equal(resolveRealtimeConfig(pages).transport, 'mqtt');
  const configured = resolveRealtimeConfig(pages, { VITE_BACKEND_URL: 'https://cinema.example' });
  assert.equal(configured.transport, 'socket');
  assert.equal(configured.backendUrl, 'https://cinema.example');
  for (const hostname of ['localhost', '127.0.0.1', '192.168.1.5', 'cinema.example']) {
    assert.equal(resolveRealtimeConfig({ hostname, origin: `http://${hostname}:4000` }).transport, 'socket');
  }
});

test('video links work without localhost, and unrelated domains are rejected', () => {
  for (const input of ['dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=5',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) {
    assert.equal(parseYouTubeVideo(input).id, 'dQw4w9WgXcQ');
  }
  assert.throws(() => parseYouTubeVideo('https://example.com/watch?v=dQw4w9WgXcQ'));
});

test('late join receives the current video, queue, chat and advancing clock', async t => {
  const connect = createBroker();
  const host = createRoom(t, connect, 'late', 'host');
  await waitFor(() => host.connected);
  host.emit('add-video', { url: 'dQw4w9WgXcQ', playNow: true });
  host.emit('add-video', { url: 'aqz-KE-bpKQ' });
  host.emit('sync-action', { action: 'seek', time: 42 });
  host.emit('send-message', { text: 'before guest joined' });
  const guest = createRoom(t, connect, 'late', 'guest');
  await waitFor(() => guest.connected && guest.observed?.users.length === 2);
  assert.equal(guest.observed.currentVideo.id, 'dQw4w9WgXcQ');
  assert.equal(guest.observed.queue[0].id, 'aqz-KE-bpKQ');
  assert.equal(guest.observed.chat[0].text, 'before guest joined');
  assert.ok(guest.observed.playback.currentTime >= 42);
  await waitFor(() => guest.heartbeat?.time > 42);
  assert.notEqual(guest.observed.users[0].seatId, guest.observed.users[1].seatId);
});

test('concurrent guests share commands, seats and host playback authority', async t => {
  const connect = createBroker();
  const host = createRoom(t, connect, 'commands', 'host');
  await waitFor(() => host.connected);
  const a = createRoom(t, connect, 'commands', 'a');
  const b = createRoom(t, connect, 'commands', 'b');
  await waitFor(() => a.connected && b.connected && host.state.users.length === 3);
  a.emit('add-video', { url: 'dQw4w9WgXcQ' });
  b.emit('add-video', { url: 'aqz-KE-bpKQ' });
  await waitFor(() => a.observed.queue.length === 2 && b.observed.queue.length === 2);
  a.emit('select-seat', { seatId: 'J10' });
  b.emit('select-seat', { seatId: 'J10' });
  a.emit('send-message', { text: 'shared chat' });
  await waitFor(() => b.observed.chat.length === 1);
  assert.equal(b.observed.seats.find(seat => seat.id === 'J10').occupiedBy, a.id);
  const video = host.state.currentVideo.id;
  a.emit('video-ended');
  a.emit('sync-action', { action: 'pause', time: 99 });
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(host.state.currentVideo.id, video);
  assert.equal(host.state.playback.isPlaying, true);
  host.emit('sync-action', { action: 'pause', time: 18 });
  host.emit('sync-action', { action: 'seek', time: 25 });
  await waitFor(() => b.observed.playback.currentTime === 25);
  assert.equal(b.observed.playback.isPlaying, false);
  a.emit('remove-from-queue', { index: 0 });
  await waitFor(() => b.observed.queue.length === 1);
});

test('room punctuation stays isolated and simultaneous startup elects one host', async t => {
  const connect = createBroker();
  const a = createRoom(t, connect, '01', 'a');
  const b = createRoom(t, connect, '01', 'b');
  const other = createRoom(t, connect, '0-1', 'other');
  await waitFor(() => a.connected && b.connected && other.connected);
  await waitFor(() => a.observed.users.length === 2 && b.observed.users.length === 2);
  assert.equal(Number(a.isHost) + Number(b.isHost), 1);
  assert.equal(a.hostId, b.hostId);
  assert.equal(other.observed.users.length, 1);
  assert.notEqual(a.topic, other.topic);
});

test('host departure preserves video and queued videos on the next host', async t => {
  const connect = createBroker();
  const host = createRoom(t, connect, 'handover', 'host');
  await waitFor(() => host.connected);
  const guest = createRoom(t, connect, 'handover', 'guest');
  await waitFor(() => guest.connected);
  host.emit('add-video', { url: 'aqz-KE-bpKQ' });
  host.emit('sync-action', { action: 'pause', time: 75 });
  await waitFor(() => guest.observed.queue.length === 1 && !guest.observed.playback.isPlaying);
  host.disconnect();
  await waitFor(() => guest.isHost && guest.observed.users.length === 1);
  assert.equal(guest.observed.playback.currentTime, 75);
  guest.emit('skip-video');
  assert.equal(guest.observed.currentVideo.id, 'aqz-KE-bpKQ');
});

test('reconnect requests the latest room instead of creating a second room', async t => {
  const connect = createBroker();
  const host = createRoom(t, connect, 'reconnect', 'host');
  await waitFor(() => host.connected);
  const guest = createRoom(t, connect, 'reconnect', 'guest');
  await waitFor(() => guest.connected);
  guest.client.connected = false;
  guest.client.emit('close');
  host.emit('add-video', { url: 'aqz-KE-bpKQ', playNow: true });
  guest.client.connected = true;
  guest.client.emit('connect');
  await waitFor(() => guest.connected && guest.observed.currentVideo.id === 'aqz-KE-bpKQ');
  assert.equal(guest.observed.users.length, 2);
  assert.equal(guest.hostId, host.id);
});

test('a returning former host adopts changes made during its disconnect', async t => {
  const connect = createBroker();
  const host = createRoom(t, connect, 'returning-host', 'host');
  await waitFor(() => host.connected);
  const guest = createRoom(t, connect, 'returning-host', 'guest');
  await waitFor(() => guest.connected);
  host.client.connected = false;
  host.client.emit('close');
  await waitFor(() => guest.isHost, 'host timeout and handover');
  guest.emit('add-video', { url: 'aqz-KE-bpKQ', playNow: true });
  host.client.connected = true;
  host.client.emit('connect');
  await waitFor(() => host.connected && host.observed.currentVideo.id === 'aqz-KE-bpKQ');
  assert.equal(host.isHost, false);
  assert.equal(host.hostId, guest.id);
});

test('meme choices synchronize, survive host handover and can return to classic', async t => {
  const connect = createBroker();
  const host = createRoom(t, connect, 'memes', 'host');
  await waitFor(() => host.connected);
  const guest = createRoom(t, connect, 'memes', 'guest', 'oiia-cat');
  await waitFor(() => guest.connected);
  assert.equal(host.state.users.find(user => user.id === guest.id).characterId, 'oiia-cat');
  guest.emit('update-profile', { characterId: 'kha-banh', nickname: 'Dancer' });
  await waitFor(() => host.state.users.find(user => user.id === guest.id).characterId === 'kha-banh');
  const late = createRoom(t, connect, 'memes', 'late', 'spongebob-gif');
  await waitFor(() => late.connected);
  assert.equal(late.observed.users.find(user => user.id === guest.id).characterId, 'kha-banh');
  guest.emit('toggle-stage', { isStage: true });
  await waitFor(() => late.observed.users.find(user => user.id === guest.id).isStage);
  host.disconnect();
  await waitFor(() => guest.isHost);
  assert.equal(guest.observed.users.find(user => user.id === late.id).characterId, 'spongebob-gif');
  guest.emit('update-profile', { characterId: 'classic' });
  await waitFor(() => late.observed.users.find(user => user.id === guest.id).characterId === 'classic');
  late.emit('update-profile', { characterId: 'https://untrusted.example/character.gif' });
  await waitFor(() => guest.state.users.find(user => user.id === late.id).characterId === 'classic');
});
