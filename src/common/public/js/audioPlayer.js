/**
 * Custom Themed Audio Player — enhances <audio controls> elements outside .ql-editor
 * into a cohesive Kesatria Academy (#003060 / #E4F1F7) audio player card.
 */

const PLAY_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="w-4 h-4 ml-0.5"><path d="M8 5.14v14l11-7-11-7Z"/></svg>';
const PAUSE_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" class="w-4 h-4"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const VOLUME_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="w-4 h-4"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const MUTE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="w-4 h-4"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
const WAVE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="w-3.5 h-3.5"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>';

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function pauseOtherAudios(currentAudio) {
  document.querySelectorAll('audio').forEach((other) => {
    if (other !== currentAudio && !other.paused) {
      other.pause();
    }
  });
}

function enhanceAudioElement(audio) {
  if (!(audio instanceof HTMLAudioElement)) return;
  if (audio.dataset.kaEnhanced === 'true') return;
  if (audio.hasAttribute('data-native-audio')) return;
  if (audio.closest('.ql-editor')) return;
  if (!audio.parentElement) return;

  audio.dataset.kaEnhanced = 'true';
  audio.removeAttribute('controls');
  audio.classList.add('sr-only');
  if (!audio.getAttribute('preload')) {
    audio.setAttribute('preload', 'metadata');
  }

  const labelText = audio.dataset.audioLabel || 'Voice Note';

  const wrapper = document.createElement('div');
  wrapper.className = 'ka-audio-player';
  wrapper.setAttribute('data-ka-audio-ui', 'true');

  wrapper.innerHTML = `
    <button type="button" class="ka-audio-play-btn" aria-label="Play voice note">
      ${PLAY_ICON}
    </button>
    <div class="ka-audio-body">
      <div class="ka-audio-meta">
        <span class="ka-audio-badge">
          ${WAVE_ICON}
          <span class="ka-audio-label"></span>
        </span>
        <span class="ka-audio-time">0:00 / 0:00</span>
      </div>
      <div class="ka-audio-track" role="slider" tabindex="0" aria-label="Audio progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <div class="ka-audio-fill"></div>
        <div class="ka-audio-thumb"></div>
      </div>
    </div>
    <button type="button" class="ka-audio-mute-btn" aria-label="Mute">
      ${VOLUME_ICON}
    </button>
  `;

  const labelEl = wrapper.querySelector('.ka-audio-label');
  if (labelEl) labelEl.textContent = labelText;

  audio.insertAdjacentElement('afterend', wrapper);

  const playBtn = wrapper.querySelector('.ka-audio-play-btn');
  const timeEl = wrapper.querySelector('.ka-audio-time');
  const trackEl = wrapper.querySelector('.ka-audio-track');
  const fillEl = wrapper.querySelector('.ka-audio-fill');
  const thumbEl = wrapper.querySelector('.ka-audio-thumb');
  const muteBtn = wrapper.querySelector('.ka-audio-mute-btn');

  let isSeeking = false;

  const stopLabelToggle = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  // Prevent <label> wrappers (e.g. student quiz answer options) from selecting the radio option
  wrapper.addEventListener('click', stopLabelToggle);

  const syncPlayState = () => {
    const playing = !audio.paused && !audio.ended;
    wrapper.classList.toggle('is-playing', playing);
    if (playBtn) {
      playBtn.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
      playBtn.setAttribute('aria-label', playing ? 'Pause voice note' : 'Play voice note');
    }
  };

  const syncTimeState = () => {
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    const pct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;

    if (!isSeeking) {
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (thumbEl) thumbEl.style.left = `${pct}%`;
    }
    if (trackEl) {
      trackEl.setAttribute('aria-valuenow', String(Math.round(pct)));
    }
    if (timeEl) {
      timeEl.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
    }
  };

  const syncMuteState = () => {
    if (muteBtn) {
      muteBtn.innerHTML = audio.muted ? MUTE_ICON : VOLUME_ICON;
      muteBtn.setAttribute('aria-label', audio.muted ? 'Unmute' : 'Mute');
      muteBtn.classList.toggle('is-muted', audio.muted);
    }
  };

  const seekToClientX = (clientX) => {
    if (!trackEl || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const rect = trackEl.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const pct = ratio * 100;
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (thumbEl) thumbEl.style.left = `${pct}%`;
    audio.currentTime = ratio * audio.duration;
  };

  playBtn?.addEventListener('click', async (event) => {
    stopLabelToggle(event);
    if (audio.paused || audio.ended) {
      pauseOtherAudios(audio);
      try {
        await audio.play();
      } catch {
        syncPlayState();
      }
    } else {
      audio.pause();
    }
  });

  muteBtn?.addEventListener('click', (event) => {
    stopLabelToggle(event);
    audio.muted = !audio.muted;
    syncMuteState();
  });

  trackEl?.addEventListener('pointerdown', (event) => {
    stopLabelToggle(event);
    isSeeking = true;
    seekToClientX(event.clientX);

    const onMove = (moveEvent) => {
      seekToClientX(moveEvent.clientX);
    };
    const onUp = () => {
      isSeeking = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      syncTimeState();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  trackEl?.addEventListener('keydown', (event) => {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      audio.currentTime = Math.max(0, audio.currentTime - 5);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      playBtn?.click();
    }
  });

  audio.addEventListener('play', () => {
    pauseOtherAudios(audio);
    syncPlayState();
  });
  audio.addEventListener('pause', syncPlayState);
  audio.addEventListener('ended', () => {
    audio.currentTime = 0;
    syncPlayState();
    syncTimeState();
  });
  audio.addEventListener('loadedmetadata', syncTimeState);
  audio.addEventListener('durationchange', syncTimeState);
  audio.addEventListener('timeupdate', syncTimeState);
  audio.addEventListener('volumechange', syncMuteState);

  // Watch dynamic :src or data-audio-label updates (e.g. Alpine edit/create forms)
  const attrObserver = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.attributeName === 'src') {
        audio.pause();
        syncPlayState();
        syncTimeState();
      } else if (m.attributeName === 'data-audio-label' && labelEl) {
        labelEl.textContent = audio.dataset.audioLabel || 'Voice Note';
      }
    }
  });
  attrObserver.observe(audio, { attributes: true, attributeFilter: ['src', 'data-audio-label'] });

  syncPlayState();
  syncTimeState();
  syncMuteState();
}

export function initThemedAudioPlayers(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  if (root instanceof HTMLAudioElement) {
    enhanceAudioElement(root);
    return;
  }
  root.querySelectorAll('audio[controls]').forEach(enhanceAudioElement);
}

let observerStarted = false;
export function startThemedAudioObserver() {
  if (typeof document === 'undefined' || observerStarted) return;
  observerStarted = true;

  const run = () => initThemedAudioPlayers(document);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node instanceof HTMLElement) {
          if (node.tagName === 'AUDIO' && node.hasAttribute('controls')) {
            enhanceAudioElement(node);
          } else if (node.querySelectorAll) {
            initThemedAudioPlayers(node);
          }
        }
      }
    }
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    });
  }
}
