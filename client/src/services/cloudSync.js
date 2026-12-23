import mqtt from 'mqtt';
import { parseYouTubeVideo } from './youtubeVideo.js';
import { normalizeCharacterId } from '../../../shared/characters.js';

const DEFAULT_VIDEO = {
  id: 'JGwWNGJdvx8', title: 'Ed Sheeran - Shape of You (Official Music Video)',
  author: 'Ed Sheeran', url: 'https://www.youtube.com/watch?v=JGwWNGJdvx8',
};

const seats = () => Array.from({ length: 100 }, (_, index) => ({
  id: `${String.fromCharCode(65 + Math.floor(index / 10))}${index % 10 + 1}`,
  row: String.fromCharCode(65 + Math.floor(index / 10)), number: index % 10 + 1,
  rowIndex: Math.floor(index / 10), occupiedBy: null,
}));

// A single elected host owns the room. Guests send commands instead of overwriting
// the room with their own local React state. The API matches the Socket.IO client.
export class CloudRoomSync {
  constructor({ roomId, myUser, brokerUrl = 'wss://broker.emqx.io:8084/mqtt',
    connect = mqtt.connect, discoveryMs = 1500, heartbeatMs = 3000, peerTimeoutMs = 30000 }) {
    this.roomId = String(roomId || '01').trim().toLowerCase();
    this.topic = `cine86/rooms/v4/${encodeURIComponent(this.roomId)}`;
    this.id = `${myUser.id}_${Math.random().toString(36).slice(2, 10)}`;
    this.myUser = { ...myUser, id: this.id, characterId: normalizeCharacterId(myUser.characterId) };
    this.joinedAt = Date.now();
    this.listeners = new Map();
    this.peers = new Map();
    this.connected = false;
    this.destroyed = false;
    this.isHost = false;
    this.hostId = null;
    this.state = null;
    this.votes = new Set();
    this.seenCommands = new Set();
    this.heartbeatMs = heartbeatMs;
    this.peerTimeoutMs = peerTimeoutMs;
    this.client = connect(brokerUrl, {
      clientId: `c86_${this.id}`, clean: true, connectTimeout: 8000,
      reconnectPeriod: 3000,
      will: { topic: this.topic, payload: JSON.stringify({ type: 'leave', senderId: this.id }), qos: 1 },
    });
    this.client.on('connect', () => {
      this.client.subscribe(this.topic, { qos: 1 }, (error, grants) => {
        if (this.destroyed) return;
        if (error || grants?.some(grant => grant.qos === 128)) {
          this.notify('connect_error', error || new Error('Không thể tham gia phòng'));
          return;
        }
        this.publish({ type: 'hello', user: this.myUser, joinedAt: this.joinedAt });
        this.publish({ type: 'request-state' });
        clearTimeout(this.discoveryTimer);
        this.discoveryTimer = setTimeout(() => this.electHost(), discoveryMs);
      });
    });
    this.client.on('message', (topic, payload) => {
      if (this.destroyed || topic !== this.topic) return;
      try {
        const message = JSON.parse(payload.toString());
        if (message.senderId !== this.id) this.receive(message);
      } catch (error) { console.warn('[CloudSync] Gói tin phòng không hợp lệ:', error.message); }
    });
    this.client.on('error', error => this.notify('connect_error', error));
    this.client.on('close', () => {
      clearTimeout(this.discoveryTimer);
      this.connected = false;
      this.isHost = false;
      this.hostId = null;
      this.notify('disconnect');
    });
    this.timer = setInterval(() => this.tick(), heartbeatMs);
  }

  on(event, callback) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(callback);
    return this;
  }

  notify(event, payload) {
    if (!this.destroyed) this.listeners.get(event)?.forEach(callback => callback(payload));
  }

  publish(message) {
    if (this.destroyed || !this.client.connected) return false;
    this.client.publish(this.topic, JSON.stringify({ ...message, senderId: this.id }), { qos: 1 });
    return true;
  }

  activate() {
    if (this.connected) return;
    this.connected = true;
    this.notify('connect');
  }

  electHost() {
    if (!this.client.connected || this.destroyed) return;
    // Respect a live host discovered through a state response or heartbeat.
    if (!this.hostId || (this.hostId !== this.id && !this.peers.has(this.hostId))) {
      const candidates = [{ id: this.id, joinedAt: this.joinedAt },
        ...Array.from(this.peers, ([id, peer]) => ({ id, joinedAt: peer.joinedAt }))];
      candidates.sort((a, b) => a.joinedAt - b.joinedAt || a.id.localeCompare(b.id));
      this.hostId = candidates[0].id;
    }
    this.isHost = this.hostId === this.id;
    if (this.isHost) {
      this.state ||= { id: this.roomId, users: [], seats: seats(), currentVideo: DEFAULT_VIDEO,
        playback: { isPlaying: true, currentTime: 0, lastUpdatedAt: Date.now() }, queue: [], chat: [] };
      this.addUser(this.myUser);
      for (const peer of this.peers.values()) this.addUser(peer.user);
      this.activate();
      this.broadcastState();
    } else {
      this.publish({ type: 'request-state' });
    }
  }

  addUser(profile) {
    if (!this.state || this.state.users.some(user => user.id === profile.id)) return;
    const seat = this.state.seats.find(item => !item.occupiedBy);
    if (seat) seat.occupiedBy = profile.id;
    this.state.users.push({ ...profile, characterId: normalizeCharacterId(profile.characterId), seatId: seat?.id || null, isStage: false });
  }

  snapshot() {
    const playback = this.state.playback;
    return {
      ...this.state, hostId: this.hostId,
      users: this.state.users.map(user => ({ ...user, isHost: user.id === this.hostId })),
      playback: { ...playback, currentTime: playback.currentTime +
        (playback.isPlaying ? (Date.now() - playback.lastUpdatedAt) / 1000 : 0), lastUpdatedAt: Date.now() },
      skipVotesCount: this.votes.size,
      requiredVotes: Math.max(1, Math.ceil(this.state.users.length * 0.35)),
      totalUsers: this.state.users.length,
    };
  }

  broadcastState(targetId) {
    if (!this.isHost || !this.state) return;
    const state = this.snapshot();
    this.publish({ type: 'state', targetId, state });
    this.notify('room-state', structuredClone(state));
  }

  receive(message) {
    const sender = message.senderId;
    if (typeof sender !== 'string') return;
    switch (message.type) {
      case 'hello':
      case 'presence': {
        if (!message.user || message.user.id !== sender) return;
        const isNew = !this.peers.has(sender);
        this.peers.set(sender, { user: message.user, joinedAt: message.joinedAt, lastSeen: Date.now() });
        if (message.type === 'hello') {
          this.publish({ type: 'presence', user: this.myUser, joinedAt: this.joinedAt });
        }
        if (this.isHost) {
          this.addUser(message.user);
          if (isNew || message.type === 'hello') this.broadcastState();
        } else if (isNew) this.publish({ type: 'request-state' });
        break;
      }
      case 'request-state':
        if (this.isHost) this.broadcastState(sender);
        break;
      case 'state': {
        if (message.targetId && message.targetId !== this.id) return;
        const state = message.state;
        if (!state || state.hostId !== sender || !Array.isArray(state.users)) return;
        if (!this.peers.has(sender)) return;
        // Resolve simultaneous startup deterministically, without accepting two hosts.
        if (this.isHost) {
          const peer = this.peers.get(sender);
          if (peer.joinedAt > this.joinedAt || (peer.joinedAt === this.joinedAt && sender > this.id)) {
            this.broadcastState();
            return;
          }
        } else if (this.hostId && this.hostId !== sender && this.peers.has(this.hostId)) return;
        this.hostId = sender;
        this.isHost = false;
        this.state = { ...state, playback: { ...state.playback, lastUpdatedAt: Date.now() } };
        if (!state.users.some(user => user.id === this.id)) {
          this.publish({ type: 'hello', user: this.myUser, joinedAt: this.joinedAt });
          return;
        }
        this.myUser = { ...this.myUser, ...state.users.find(user => user.id === this.id) };
        this.activate();
        this.notify('room-state', structuredClone(this.state));
        break;
      }
      case 'playback':
        if (sender === this.hostId && this.state && !this.isHost) {
          this.state.playback = { ...message.playback, lastUpdatedAt: Date.now() };
          this.notify('heartbeat-sync', { time: message.playback.currentTime, isPlaying: message.playback.isPlaying });
        }
        break;
      case 'command':
        if (this.isHost && this.peers.has(sender) && !this.seenCommands.has(message.commandId)) {
          this.seenCommands.add(message.commandId);
          if (this.seenCommands.size > 500) this.seenCommands.delete(this.seenCommands.values().next().value);
          this.applyCommand(sender, message.event, message.payload || {});
        }
        break;
      case 'error':
        if (message.targetId === this.id && sender === this.hostId) this.notify('error-message', message.text);
        break;
      case 'reaction':
        if (sender === this.hostId) this.notify('new-reaction', message);
        break;
      case 'leave': this.removePeer(sender); break;
      default: break;
    }
  }

  emit(event, payload = {}) {
    if (event === 'join-room') {
      Object.assign(this.myUser, { nickname: payload.nickname, avatar: payload.avatar, color: payload.color });
      this.myUser.characterId = normalizeCharacterId(payload.characterId);
      return this;
    }
    if (!this.connected) {
      this.notify('error-message', 'Chưa kết nối được phòng. Hãy chờ kết nối lại rồi thử gửi.');
      return this;
    }
    if (event === 'update-profile') {
      for (const key of ['nickname', 'avatar', 'color', 'gender']) {
        if (typeof payload[key] === 'string') this.myUser[key] = payload[key];
      }
      if (payload.characterId !== undefined) this.myUser.characterId = normalizeCharacterId(payload.characterId);
    }
    if (this.isHost) this.applyCommand(this.id, event, payload);
    else this.publish({ type: 'command', commandId: `${this.id}_${Date.now()}_${Math.random()}`, event, payload });
    return this;
  }

  nextVideo() {
    if (this.state.queue.length) this.state.currentVideo = this.state.queue.shift();
    this.state.playback = { isPlaying: true, currentTime: 0, lastUpdatedAt: Date.now() };
    this.votes.clear();
  }

  applyCommand(sender, event, payload) {
    const state = this.state;
    const user = state.users.find(item => item.id === sender);
    if (!user) return;
    switch (event) {
      case 'sync-action': {
        if (sender !== this.hostId || !['play', 'pause', 'seek'].includes(payload.action)) return;
        const current = this.snapshot().playback;
        state.playback = {
          isPlaying: payload.action === 'seek' ? current.isPlaying : payload.action === 'play',
          currentTime: Number.isFinite(payload.time) ? Math.max(0, payload.time) : current.currentTime,
          lastUpdatedAt: Date.now(),
        };
        break;
      }
      case 'video-ended':
      case 'skip-video':
        if (sender !== this.hostId) return;
        this.nextVideo();
        break;
      case 'add-video': {
        let video;
        try { video = parseYouTubeVideo(payload.url); } catch {
          const text = 'Link hoặc Video ID YouTube không hợp lệ!';
          if (sender === this.id) this.notify('error-message', text);
          else this.publish({ type: 'error', targetId: sender, text });
          return;
        }
        video.addedBy = user.nickname;
        if (payload.playNow || !state.currentVideo) {
          state.currentVideo = video;
          state.playback = { isPlaying: true, currentTime: 0, lastUpdatedAt: Date.now() };
          this.votes.clear();
        } else state.queue.push(video);
        break;
      }
      case 'remove-from-queue':
        if (!Number.isInteger(payload.index) || payload.index < 0 || payload.index >= state.queue.length) return;
        state.queue.splice(payload.index, 1);
        break;
      case 'vote-skip':
        if (this.votes.has(sender)) this.votes.delete(sender);
        else this.votes.add(sender);
        if (this.votes.size >= Math.max(1, Math.ceil(state.users.length * 0.35))) this.nextVideo();
        break;
      case 'select-seat': {
        const target = state.seats.find(seat => seat.id === payload.seatId);
        if (!target || (target.occupiedBy && target.occupiedBy !== sender)) return;
        state.seats.forEach(seat => { if (seat.occupiedBy === sender) seat.occupiedBy = null; });
        target.occupiedBy = sender;
        user.seatId = target.id;
        user.isStage = false;
        break;
      }
      case 'toggle-stage': user.isStage = Boolean(payload.isStage); break;
      case 'update-profile':
        for (const key of ['nickname', 'avatar', 'color', 'gender']) {
          if (typeof payload[key] === 'string') user[key] = payload[key];
        }
        if (payload.characterId !== undefined) user.characterId = normalizeCharacterId(payload.characterId);
        break;
      case 'send-message': {
        const text = String(payload.text || '').trim().slice(0, 300);
        if (!text) return;
        state.chat.push({ id: `${sender}_${Date.now()}_${Math.random()}`, userId: sender,
          nickname: user.nickname, avatar: user.avatar, color: user.color, seatId: user.seatId,
          text, isStage: user.isStage, timestamp: Date.now() });
        state.chat = state.chat.slice(-60);
        break;
      }
      case 'send-reaction':
        this.publish({ type: 'reaction', emoji: payload.emoji });
        this.notify('new-reaction', payload);
        return;
      default: return;
    }
    this.broadcastState();
  }

  removePeer(id) {
    if (!this.peers.has(id)) return;
    this.peers.delete(id);
    this.votes.delete(id);
    if (this.state) {
      this.state.users = this.state.users.filter(user => user.id !== id);
      this.state.seats.forEach(seat => { if (seat.occupiedBy === id) seat.occupiedBy = null; });
      // Freeze the last received state at its current position before a host handover.
      if (this.hostId === id) this.state.playback = this.snapshot().playback;
    }
    if (this.hostId === id) { this.hostId = null; this.electHost(); }
    else if (this.isHost) this.broadcastState();
  }

  tick() {
    if (this.destroyed || !this.client.connected) return;
    this.publish({ type: 'presence', user: this.myUser, joinedAt: this.joinedAt });
    for (const [id, peer] of this.peers) {
      if (Date.now() - peer.lastSeen > this.peerTimeoutMs) this.removePeer(id);
    }
    if (this.isHost && this.state) {
      const playback = this.snapshot().playback;
      this.publish({ type: 'playback', playback });
      this.notify('heartbeat-sync', { time: playback.currentTime, isPlaying: playback.isPlaying });
    } else if (!this.connected) this.publish({ type: 'request-state' });
  }

  disconnect() {
    if (this.destroyed) return;
    this.publish({ type: 'leave' });
    this.destroyed = true;
    this.connected = false;
    clearInterval(this.timer);
    clearTimeout(this.discoveryTimer);
    this.client.end();
    this.listeners.clear();
  }
}
