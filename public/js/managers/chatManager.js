// chatManager.js — Transcript display and DataStream message handling

class ChatManager {
  constructor() {
    this.messagesEl = document.getElementById('chat-messages');
    this.typingEl = document.getElementById('typing-indicator');
    // Map of turn_id -> message element, for streaming partial updates
    this._partials = new Map();
  }

  // Called by AgoraManager when a DataStream transcription message arrives
  receiveMessage(rawMsg) {
    let msg;
    try {
      msg = JSON.parse(rawMsg);
    } catch {
      return;
    }

    const object = msg.object;

    if (object === 'user.transcription' && msg.text) {
      this._upsertMessage('user', msg.turn_id, msg.text, msg.final === true);
    } else if (object === 'assistant.transcription' && msg.text) {
      // turn_status: 0=IN_PROGRESS (streaming), 1=END (final), 2=INTERRUPTED (final)
      const isFinal = msg.turn_status !== 0;
      this._upsertMessage('assistant', msg.turn_id, msg.text, isFinal);
    }
  }

  // Called by AgoraManager when a _publish_message media result arrives
  receiveMedia(content) {
    const el = document.createElement('div');
    el.className = 'message assistant media-message';

    if (content.type === 'image') {
      for (const url of content.image_urls || []) {
        const img = document.createElement('img');
        img.src = url;
        img.className = 'media-img';
        img.alt = content.prompt || 'Generated image';
        el.appendChild(img);
      }
    } else if (content.type === 'video') {
      const video = document.createElement('video');
      video.src = content.download_url;
      video.className = 'media-video';
      video.controls = true;
      video.preload = 'metadata';
      el.appendChild(video);
    }

    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    el.appendChild(time);

    this.messagesEl.appendChild(el);
    this._scrollToBottom();
  }

  // Show/hide typing indicator
  setTyping(visible) {
    if (this.typingEl) {
      this.typingEl.style.display = visible ? 'flex' : 'none';
    }
  }

  // Add a locally-sent message to chat immediately (RTM doesn't echo back to sender)
  addLocalMessage(role, text) {
    this._appendMessage(role, text, Date.now());
  }

  // Add a final message from history (after conversation ends)
  addHistoryMessage(role, content, timestamp) {
    this._appendMessage(role, content, timestamp);
  }

  clearMessages() {
    if (this.messagesEl) this.messagesEl.innerHTML = '';
    this._partials.clear();
  }

  // --- Private ---

  _upsertMessage(role, turnId, text, isFinal) {
    if (turnId && this._partials.has(turnId)) {
      // Update existing partial
      const el = this._partials.get(turnId);
      const bubble = el.querySelector('.bubble');
      if (bubble) bubble.textContent = text;
      if (isFinal) {
        el.classList.remove('partial');
        this._partials.delete(turnId);
      }
    } else {
      const el = this._appendMessage(role, text, Date.now());
      if (!isFinal && turnId) {
        el.classList.add('partial');
        this._partials.set(turnId, el);
      }
    }
    this._scrollToBottom();
  }

  _appendMessage(role, content, timestamp) {
    const el = document.createElement('div');
    el.className = `message ${role}`;

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.textContent = content;

    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    el.appendChild(bubble);
    el.appendChild(time);
    this.messagesEl.appendChild(el);
    this._scrollToBottom();
    return el;
  }

  _scrollToBottom() {
    if (this.messagesEl) {
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    }
  }
}
