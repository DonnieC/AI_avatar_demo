// agoraManager.js — Agora RTC (audio + avatar video) + RTM (transcripts + messaging)

class AgoraManager {
  constructor() {
    this.rtcClient = null;
    this.rtmClient = null;
    this.localAudioTrack = null;
    this.isMuted = false;
    this.appId = null;
    this.channel = null;
    this.uid = null;
    this.agentUid = null;  // Set when agent joins RTC channel

    // Callbacks set by main.js
    this.onAgentState = null;    // (state: 'idle'|'listening'|'thinking'|'speaking') => void
    this.onMessage = null;       // (rawMsg: string) => void
    this.onMedia = null;         // (content: {type:'image'|'video', ...}) => void
    this.onAgentLeft = null;     // () => void
    this.onRemoteAudioReady = null; // (audioTrack) => void — fired when remote audio subscribed
    this.suppressVideoSubscribe = false; // set true in 3D avatar mode
    this.remoteAudioTrack = null;
    // this.onTextSent = null;      // (text: string) => void — for local chat echo

    // Cached stats from event-based APIs
    this._networkQuality = { uplink: 0, downlink: 0 };
    this._volumeLevel = 0;

    // DataStream chunk reassembly cache (kept for fallback)
    this._msgCache = {};
  }

  // --- RTC ---

  async initRTC(appId, channel, token, uid) {
    this.appId = appId;
    this.channel = channel;

    this.rtcClient = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
    AgoraRTC.setLogLevel(1);

    this.rtcClient.on('user-joined', this._onUserJoined.bind(this));
    this.rtcClient.on('user-published', this._onUserPublished.bind(this));
    this.rtcClient.on('user-unpublished', this._onUserUnpublished.bind(this));
    this.rtcClient.on('user-left', this._onUserLeft.bind(this));
    this.rtcClient.on('stream-message', this._onStreamMessage.bind(this));

    // Enable volume indicator for local/remote users
    this.rtcClient.enableAudioVolumeIndicator();

    // Cache network quality and volume for stats polling
    this.rtcClient.on('network-quality', (stats) => {
      this._networkQuality = { uplink: stats.uplinkNetworkQuality, downlink: stats.downlinkNetworkQuality };
    });
    this.rtcClient.on('volume-indicator', (volumes) => {
      // Pick the loudest remote volume
      const remote = volumes.filter(v => v.uid !== this.uid);
      this._volumeLevel = remote.length > 0 ? Math.max(...remote.map(v => v.level)) : 0;
    });

    if (uid === undefined || uid === null || uid === '') {
      throw new Error('RTC UID is required. Expected rtc_uid=1.');
    }
    const requestedUid = String(uid);
    const joinUid = /^\d+$/.test(requestedUid) ? Number(requestedUid) : requestedUid;
    this.uid = await this.rtcClient.join(appId, channel, token || null, joinUid);
    console.log('[RTC] Joined channel', channel, 'as uid', this.uid);
    if (String(this.uid) !== requestedUid) {
      throw new Error(`RTC UID mismatch: requested ${requestedUid}, joined as ${this.uid}.`);
    }
  }

  async initRTM(appId, channel, token, uid) {
    this.rtmClient = new AgoraRTM.RTM(appId, String(uid));

    this.rtmClient.addEventListener('message', this._onRtmMessage.bind(this));
    this.rtmClient.addEventListener('presence', this._onRtmPresence.bind(this));
    this.rtmClient.addEventListener('status', (event) => {
      console.log('[RTM] Status:', event.state);
    });

    await this.rtmClient.login(token ? { token } : {});
    await this.rtmClient.subscribe(channel, { withMessage: true, withPresence: true });
    console.log('[RTM] Logged in and subscribed to channel', channel);
  }

  async publishMicrophone() {
    this.localAudioTrack = await AgoraRTC.createMicrophoneAudioTrack({
      encoderConfig: 'music_standard',
    });
    await this.rtcClient.publish([this.localAudioTrack]);
    console.log('[RTC] Microphone published', {
      uid: this.uid,
      muted: this.localAudioTrack.muted,
      enabled: this.localAudioTrack.enabled,
    });
  }

  async toggleMute() {
    if (!this.localAudioTrack) return;
    this.isMuted = !this.isMuted;
    await this.localAudioTrack.setMuted(this.isMuted);
    console.log('[RTC] Mute:', this.isMuted);
    return this.isMuted;
  }

  async leaveChannel() {
    if (this.localAudioTrack) {
      this.localAudioTrack.stop();
      this.localAudioTrack.close();
      this.localAudioTrack = null;
    }
    if (this.rtcClient) {
      await this.rtcClient.leave();
      this.rtcClient = null;
    }
    if (this.rtmClient) {
      try {
        await this.rtmClient.unsubscribe(this.channel);
        await this.rtmClient.logout();
      } catch (err) {
        console.warn('[RTM] Cleanup error:', err);
      }
      this.rtmClient = null;
    }
    this.agentUid = null;
    this.remoteAudioTrack = null;
    console.log('[RTC+RTM] Left channel');

    // Clear avatar video (remove only injected video elements, keep placeholder)
    const container = document.getElementById('avatar-container');
    if (container) {
      container.querySelectorAll('video').forEach(v => v.remove());
    }
  }

  async rtcSubscribe(user, mediaType) {
    if (mediaType === 'audio') {
      await this.rtcClient.subscribe(user, mediaType);
      user.audioTrack.play();
      this.remoteAudioTrack = user.audioTrack;
      if (this.onRemoteAudioReady) this.onRemoteAudioReady(user.audioTrack);
    }

    if (mediaType === 'video') {
      if (this.suppressVideoSubscribe) {
        console.log('[RTC] Video subscription suppressed (3D avatar mode)');
        return;
      }
      await this.rtcClient.subscribe(user, mediaType);
      const container = document.getElementById('avatar-container');
      if (container) user.videoTrack.play(container);
    }
  }

  async sendTextMessage(text) {
    if (!this.rtmClient) {
      console.warn('[RTM] Cannot send text: not connected');
      return;
    }

    // Publish to the channel — agent is subscribed and will pick it up
    const payload = JSON.stringify({ message: text, priority: 'INTERRUPTED', interruptable: true });

    await this.rtmClient.publish(this.channel, payload, {
      customType: 'user.transcription',
    });

    console.log('[RTM] Sent text to channel', this.channel, ':', text);

    // // RTM does not echo back to sender — add to chat locally
    // if (this.onTextSent) this.onTextSent(text);
  }

  // --- Stats ---

  getStats() {
    if (!this.rtcClient) return null;
    const rtc = this.rtcClient.getRTCStats();
    const remoteVideo = this.rtcClient.getRemoteVideoStats();
    const remoteAudio = this.rtcClient.getRemoteAudioStats();

    // Pick agent UID stats (first remote user)
    const agentVideoStats = this.agentUid ? remoteVideo[this.agentUid] : Object.values(remoteVideo)[0];
    const agentAudioStats = this.agentUid ? remoteAudio[this.agentUid] : Object.values(remoteAudio)[0];

    return {
      rtt: rtc.RTT || 0,
      sendBitrate: rtc.SendBitrate || 0,
      recvBitrate: rtc.RecvBitrate || 0,
      duration: rtc.Duration || 0,
      networkQuality: this._networkQuality,
      volumeLevel: this._volumeLevel,
      video: agentVideoStats || null,
      audio: agentAudioStats || null,
    };
  }

  // --- Private event handlers ---

  _onUserJoined(user) {
    console.log('[RTC] Remote user joined:', user.uid);
    // First remote user to join is the agent
    if (!this.agentUid) {
      this.agentUid = String(user.uid);
      console.log('[RTC] Agent UID set to:', this.agentUid);
    }
  }

  _onUserPublished(user, mediaType) {
    this.rtcSubscribe(user, mediaType);
    console.log('[RTC] Subscribed to remote user', user.uid, 'mediaType:', mediaType);

  }

  _onUserUnpublished(user, mediaType) {
    console.log('[RTC] Remote user unpublished', user.uid, mediaType);
    if (mediaType === 'audio') {
      this.remoteAudioTrack = null;
    }
  }

  _onUserLeft(user) {
    console.log('[RTC] Remote user left', user.uid);
    // Clear avatar video if agent left (keep placeholder)
    const container = document.getElementById('avatar-container');
    if (container) container.querySelectorAll('video').forEach(v => v.remove());
    if (this.onAgentLeft) this.onAgentLeft();
  }

  _onRtmMessage(event) {
    const raw = typeof event.message === 'string' ? event.message : new TextDecoder().decode(event.message);
    console.log('[RTM] Message from', event.publisher, ':', raw);

    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      console.warn('[RTM] Failed to parse message:', raw);
      return;
    }

    if (msg.object === 'message.state' && msg.state && this.onAgentState) {
      this.onAgentState(msg.state);
    } else if (
      (msg.object === 'user.transcription' || msg.object === 'assistant.transcription') &&
      this.onMessage
    ) {
      this.onMessage(JSON.stringify(msg));
    } else if (msg.object === 'message.user' && (msg.content?.type === 'image' || msg.content?.type === 'video') && this.onMedia) {
      this.onMedia(msg.content);
    } else {
      console.log('[RTM] Unhandled message object:', msg.object, msg);
    }
  }

  _onRtmPresence(event) {
    console.log('[RTM] Presence event:', event.eventType, 'publisher:', event.publisher, 'stateChanged:', event.stateChanged);

    if (event.eventType === 'REMOTE_STATE_CHANGED') {
      const state = event.stateChanged?.state || event.stateChanged?.agent_rtc_status || event.stateChanged?.status;
      if (state && this.onAgentState) {
        console.log('[RTM] Agent state from presence:', state);
        this.onAgentState(state);
      }
    }
  }

  _onStreamMessage(uid, stream) {
    console.log('[RTC] Stream message chunk from uid', uid, 'size:', stream.byteLength);
    // Wire format: "{message_id}|{part_idx}|{part_sum}|{base64_json}"
    const chunk = new TextDecoder().decode(stream);
    const pipeIdx = chunk.indexOf('|');
    if (pipeIdx === -1) {
      // console.log('[RTC] Stream message (raw) from uid', uid, ':', chunk);
      return;
    }

    const [messageId, partIdxStr, partSumStr, partData] = chunk.split('|');
    console.log(`[RTC] Chunk uid=${uid} msg=${messageId} partSum=${partSumStr} hasData=${!!partData}`);
    if (!messageId || partSumStr === '???' || !partData) return;

    const partIdx = parseInt(partIdxStr, 10);
    const partSum = parseInt(partSumStr, 10);
    // console.log(`[RTC] Chunk uid=${uid} msg=${messageId} part=${partIdx}/${partSum}`);

    if (!this._msgCache[messageId]) {
      this._msgCache[messageId] = [];
      setTimeout(() => delete this._msgCache[messageId], 5 * 60 * 1000);
    }

    const parts = this._msgCache[messageId];
    if (!parts.find(p => p.idx === partIdx)) {
      parts.push({ idx: partIdx, data: partData });
      parts.sort((a, b) => a.idx - b.idx);
    }

    if (parts.length !== partSum) return;

    // All parts received — assemble and decode
    const assembled = parts.map(p => p.data).join('');
    delete this._msgCache[messageId];

    let msg;
    try {
      msg = JSON.parse(atob(assembled));
    } catch {
      console.warn('[RTC] Failed to decode assembled message:', assembled);
      return;
    }
    // console.log('[RTC] DataStream message from uid', uid, ':', msg);

    // if (msg.tool_calls) {
    //   // console.log('[RTC] tool_calls message:', JSON.stringify(msg));
    //   for (const toolCall of msg.tool_calls) {
    //     if (toolCall.function?.name === '_publish_message') {
    //       try {
    //         const args = JSON.parse(toolCall.function.arguments);
    //         // console.log('[RTC] _publish_message content:', args.content);
    //         if (args.content?.type === 'image' || args.content?.type === 'video') {
    //           if (this.onMedia) this.onMedia(args.content);
    //         }
    //       } catch {
    //         console.warn('[RTC] Failed to parse _publish_message arguments');
    //       }
    //     }
    //   }
    // } 
    if (msg.object === 'message.state' && msg.state && this.onAgentState) {
      this.onAgentState(msg.state);
    } else if (
      (msg.object === 'user.transcription' || msg.object === 'assistant.transcription') && this.onMessage) {
      this.onMessage(JSON.stringify(msg));
    } else if (msg.object === 'message.user' && (msg.content?.type === 'image' || msg.content?.type === 'video') && this.onMedia) {
      this.onMedia(msg.content);
    } else {
      console.log('[RTC] Unhandled message object:', msg.object, msg);
    }
  }

}
