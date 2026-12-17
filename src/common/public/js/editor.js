import Quill from 'quill';
import { StyleAttributor, Scope } from 'parchment';
import QuillTableUI from 'quill-table-ui';

export const LINE_HEIGHT_WHITELIST = [
  '1',
  '1.15',
  '1.2',
  '1.25',
  '1.5',
  '1.75',
  '2',
  '2.5',
  '3',
];

export const LineHeightStyle = new StyleAttributor('lineHeight', 'line-height', {
  scope: Scope.BLOCK,
  whitelist: LINE_HEIGHT_WHITELIST,
});

export function normalizeVideoEmbedUrl(url) {
  if (!url) return '';
  let cleanUrl = String(url).trim();
  if (!cleanUrl || cleanUrl.includes('[object')) return '';

  if (!/^[a-zA-Z]+:\/\//.test(cleanUrl) && !cleanUrl.startsWith('//')) {
    cleanUrl = 'https://' + cleanUrl;
  }

  const ytWatch = cleanUrl.match(/^(?:https?:)?\/\/(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/watch.*[?&]v=([a-zA-Z0-9_-]+)/i);
  const ytShort = cleanUrl.match(/^(?:https?:)?\/\/(?:www\.|m\.)?youtu\.be\/([a-zA-Z0-9_-]+)/i);
  const ytEmbed = cleanUrl.match(/^(?:https?:)?\/\/(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]+)/i);
  const ytShorts = cleanUrl.match(/^(?:https?:)?\/\/(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/shorts\/([a-zA-Z0-9_-]+)/i);

  const videoId =
    (ytWatch && ytWatch[1]) ||
    (ytShort && ytShort[1]) ||
    (ytEmbed && ytEmbed[1]) ||
    (ytShorts && ytShorts[1]);

  if (videoId) {
    return `https://www.youtube.com/embed/${videoId}`;
  }

  return cleanUrl;
}

const BaseVideo = Quill.import('formats/video');
class CustomVideo extends BaseVideo {
  static sanitize(url) {
    const cleanUrl = normalizeVideoEmbedUrl(url);
    return super.sanitize(cleanUrl);
  }

  static create(value) {
    const sanitized = this.sanitize(value);
    const node = super.create(sanitized);
    return node;
  }

  html() {
    const val = this.value();
    const url =
      (typeof val === 'object' && val !== null ? val.video : val) ||
      (this.domNode && this.domNode.getAttribute('src')) ||
      '';
    const embedUrl = normalizeVideoEmbedUrl(url);
    return `<iframe class="ql-video" frameborder="0" allowfullscreen="true" src="${embedUrl}"></iframe>`;
  }
}

function normalizeAudioUrl(url) {
  const cleanUrl = String(url || '').trim();
  return cleanUrl.startsWith('/asset/') ? cleanUrl : '';
}

function escapeHtmlAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const BaseAudio = Quill.import('blots/block/embed');
class CustomAudio extends BaseAudio {
  static blotName = 'audio';
  static tagName = 'KA-AUDIO-BLOCK';
  static className = 'ql-audio-embed';

  static create(value) {
    const node = super.create();
    const url = normalizeAudioUrl(
      typeof value === 'object' && value !== null ? value.url : value,
    );
    node.setAttribute('contenteditable', 'false');
    const audio = document.createElement('audio');
    audio.setAttribute('controls', '');
    audio.setAttribute('preload', 'metadata');
    if (url) audio.setAttribute('src', url);
    node.appendChild(audio);
    return node;
  }

  static value(node) {
    if (!node) return '';
    const audio =
      node.tagName === 'AUDIO' ? node : node.querySelector('audio');
    return normalizeAudioUrl(
      audio ? audio.getAttribute('src') : node.getAttribute('src'),
    );
  }

  html() {
    const url = CustomAudio.value(this.domNode);
    if (!url) return '';
    return `<audio class="ql-audio-embed" controls preload="metadata" src="${escapeHtmlAttribute(url)}"></audio>`;
  }
}

Quill.register(
  {
    'attributors/style/lineHeight': LineHeightStyle,
    'attributors/style/line-height': LineHeightStyle,
    'formats/lineHeight': LineHeightStyle,
    'formats/line-height': LineHeightStyle,
    'formats/video': CustomVideo,
    'formats/audio': CustomAudio,
    'modules/tableUI': QuillTableUI,
  },
  true,
);

/**
 * Helper converter dari EditorJS blocks ke HTML jika ada data legacy
 */
export function editorJsBlocksToHtml(raw) {
  if (!raw) return '';
  let parsed = raw;
  while (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    try {
      parsed = JSON.parse(trimmed);
    } catch (e) {
      parsed = trimmed;
      break;
    }
  }

  if (parsed && Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
    return parsed.blocks
      .map(function (b) {
        const d = b.data || {};
        const type = (b.type || '').toLowerCase();
        const itemText = (i) =>
          typeof i === 'object' && i !== null
            ? i.content || i.text || ''
            : i || '';
        switch (type) {
          case 'header': {
            const lvl = Math.min(Math.max(d.level || 2, 1), 6);
            const align = d.alignment && d.alignment !== 'left' ? ' class="ql-align-' + d.alignment + '"' : '';
            return '<h' + lvl + align + '>' + (d.text || '') + '</h' + lvl + '>';
          }
          case 'paragraph': {
            const align = d.alignment && d.alignment !== 'left' ? ' class="ql-align-' + d.alignment + '"' : '';
            return '<p' + align + '>' + (d.text || '') + '</p>';
          }
          case 'list': {
            if (d.style === 'checklist') {
              const items = (d.items || []).map(function(i) {
                const content = (typeof i === 'object' && i !== null) ? (i.content || '') : i;
                const checked = (typeof i === 'object' && i !== null && i.meta && i.meta.checked);
                return '<li class="flex items-start gap-2 my-1">' +
                  '<input type="checkbox" ' + (checked ? 'checked' : '') + ' disabled class="mt-1 h-4 w-4 rounded border-gray-300 text-[#003060] focus:ring-0 cursor-default" />' +
                  '<span>' + content + '</span></li>';
              }).join('');
              return '<ul class="space-y-1 mb-3 list-none pl-0">' + items + '</ul>';
            }
            const listItems = (d.items || [])
              .map(itemText)
              .map((c) => '<li>' + c + '</li>')
              .join('');
            return d.style === 'ordered'
              ? '<ol>' + listItems + '</ol>'
              : '<ul>' + listItems + '</ul>';
          }
          case 'checklist': {
            const items = (d.items || []).map(function(i) {
              const content = (typeof i === 'object' && i !== null) ? (i.text || i.content || '') : i;
              const checked = (typeof i === 'object' && i !== null && (i.checked || (i.meta && i.meta.checked)));
              return '<li class="flex items-start gap-2 my-1">' +
                '<input type="checkbox" ' + (checked ? 'checked' : '') + ' disabled class="mt-1 h-4 w-4 rounded border-gray-300 text-[#003060] focus:ring-0 cursor-default" />' +
                '<span>' + content + '</span></li>';
            }).join('');
            return '<ul class="space-y-1 mb-3 list-none pl-0">' + items + '</ul>';
          }
          case 'image': {
            const url = (d.file && d.file.url) || d.url || (typeof d.file === 'string' ? d.file : '');
            if (!url) return '';
            const caption = d.caption
              ? '<figcaption class="text-center text-xs text-[#737373] mt-1">' + d.caption + '</figcaption>'
              : '';
            return (
              '<figure class="my-3"><img src="' +
              url +
              '" alt="' +
              (d.caption || 'image') +
              '" class="max-w-full rounded-lg" onerror="this.parentElement.style.display=\'none\'" />' +
              caption +
              '</figure>'
            );
          }
          case 'video':
          case 'embed': {
            const url = d.embed || d.source || (d.file && d.file.url) || d.url || '';
            const embedUrl = normalizeVideoEmbedUrl(url);
            return '<iframe class="ql-video" frameborder="0" allowfullscreen="true" src="' + embedUrl + '"></iframe>';
          }
          case 'table': {
            const rows = (d.content || []).map((row) => {
              const cells = (row || []).map((cell) => '<td>' + (cell || '') + '</td>').join('');
              return '<tr>' + cells + '</tr>';
            }).join('');
            return '<table><tbody>' + rows + '</tbody></table>';
          }
          case 'raw':
            return d.html || '';
          case 'quote':
            return '<blockquote>' + (d.text || '') + '</blockquote>';
          case 'code':
            return '<pre><code>' + (d.code || '') + '</code></pre>';
          case 'delimiter':
            return '<hr />';
          default:
            return d.text ? '<p>' + d.text + '</p>' : '';
        }
      })
      .join('');
  }

  return typeof parsed === 'string' ? parsed : '';
}

const MAX_EDITOR_AUDIO_BYTES = 20 * 1024 * 1024;
const MAX_EDITOR_IMAGE_BYTES = 10 * 1024 * 1024;

const EDITOR_AUDIO_MIME_MAP = {
  'audio/aac': ['.aac'],
  'audio/mp4': ['.m4a', '.mp4'],
  'audio/mpeg': ['.mp3'],
  'audio/mp3': ['.mp3'],
  'audio/ogg': ['.oga', '.ogg'],
  'audio/wav': ['.wav'],
  'audio/wave': ['.wav'],
  'audio/webm': ['.webm'],
  'audio/x-m4a': ['.m4a'],
  'audio/x-wav': ['.wav'],
};
const EDITOR_AUDIO_EXTENSIONS = ['.aac', '.m4a', '.mp4', '.mp3', '.oga', '.ogg', '.wav', '.webm'];

function formatEditorFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(filename) {
  const name = String(filename || '');
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function validateEditorAudioFile(file) {
  if (!file) return { valid: false, message: 'No audio file selected.' };
  if (file.size <= 0) return { valid: false, message: 'The audio file is empty.' };
  const ext = getFileExtension(file.name);
  const mime = String(file.type || '').split(';')[0].trim().toLowerCase();
  const allowedExts = mime ? EDITOR_AUDIO_MIME_MAP[mime] : EDITOR_AUDIO_EXTENSIONS;
  if (!allowedExts || !allowedExts.includes(ext)) {
    return {
      valid: false,
      message: 'Invalid audio format. Upload MP3, WAV, OGG, M4A, AAC, or WEBM audio.',
    };
  }
  if (file.size > MAX_EDITOR_AUDIO_BYTES) {
    return {
      valid: false,
      message: `Audio file (${formatEditorFileSize(file.size)}) exceeds the 20 MB limit.`,
    };
  }
  return { valid: true };
}

function validateEditorImageFile(file, uploadUrl) {
  if (!file) return { valid: false, message: 'No image file selected.' };
  if (file.size <= 0) return { valid: false, message: 'The image file is empty.' };
  const isPortfolio = String(uploadUrl || '').includes('/portfolio/');
  const allowedMimes = isPortfolio
    ? ['image/jpeg', 'image/jpg', 'image/png']
    : ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
  const allowedExts = isPortfolio
    ? ['.jpg', '.jpeg', '.png']
    : ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
  const ext = getFileExtension(file.name);
  const mime = String(file.type || '').split(';')[0].trim().toLowerCase();
  if ((mime && !allowedMimes.includes(mime)) || !allowedExts.includes(ext)) {
    return {
      valid: false,
      message: isPortfolio
        ? 'Format gambar tidak didukung. Gunakan JPG, JPEG, atau PNG.'
        : 'Format gambar tidak didukung. Gunakan JPG, PNG, WEBP, atau GIF.',
    };
  }
  if (file.size > MAX_EDITOR_IMAGE_BYTES) {
    return {
      valid: false,
      message: `Ukuran gambar (${formatEditorFileSize(file.size)}) melebihi batas maksimal 10 MB.`,
    };
  }
  return { valid: true };
}

function formatRecordingTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Factory inisialisasi Quill
 */
export function createQuillEditor(holder, options = {}) {
  const el = typeof holder === 'string' ? document.getElementById(holder) : holder;
  if (!el) return null;
  if (el.__quill) return el.__quill;

  const defaultLineHeights = options.lineHeights || [
    false,
    '1',
    '1.15',
    '1.25',
    '1.5',
    '1.75',
    '2',
    '2.5',
    '3',
  ];

  const toolbarOptions = options.toolbar || [
    [{ font: [] }, { size: [] }],
    [{ lineHeight: defaultLineHeights }],
    [{ header: [1, 2, 3, 4, 5, 6, false] }, 'blockquote', 'code-block'],
    ['bold', 'italic', 'underline', 'strike'],
    [{ color: [] }, { background: [] }],
    [{ script: 'sub' }, { script: 'super' }],
    [{ list: 'ordered' }, { list: 'bullet' }, { indent: '-1' }, { indent: '+1' }],
    [{ direction: 'rtl' }, { align: [] }],
    ['link', 'image', 'video', 'audio', 'record-audio', 'formula', 'table'],
    ['clean'],
  ];

  const modules = {
    toolbar: toolbarOptions,
    table: options.table !== undefined ? options.table : true,
    tableUI: options.tableUI !== undefined ? options.tableUI : true,
    ...options.modules,
  };

  const quill = new Quill(el, {
    theme: 'snow',
    placeholder: options.placeholder || 'Write your content here...',
    modules,
  });
  el.__quill = quill;
  const clipboard = quill.getModule('clipboard');
  if (clipboard && typeof clipboard.addMatcher === 'function') {
    const Delta = Quill.import('delta');
    clipboard.addMatcher('audio', (node) => {
      const url = CustomAudio.value(node);
      if (!url) return new Delta();
      return new Delta().insert({ audio: url });
    });
  }

  const ensureEditableLineAfter = (afterIndex, source = 'user') => {
    const len = quill.getLength();
    if (afterIndex >= len) {
      quill.insertText(afterIndex, '\n', source);
    } else {
      const [nextLeaf] = quill.getLeaf(afterIndex);
      if (nextLeaf instanceof CustomAudio || nextLeaf instanceof CustomVideo) {
        quill.insertText(afterIndex, '\n', source);
      }
    }
    quill.setSelection(afterIndex, 0, source);
    quill.focus();
  };

  const insertAudioEmbed = (url, preferredRange) => {
    const current = preferredRange || quill.getSelection(true);
    let insertIndex = current
      ? current.index
      : Math.max(0, quill.getLength() - 1);
    if (current && current.length > 0) {
      quill.deleteText(insertIndex, current.length, 'user');
    }
    insertIndex = Math.min(
      Math.max(0, insertIndex),
      Math.max(0, quill.getLength() - 1),
    );
    quill.insertEmbed(insertIndex, 'audio', url, 'user');

    let audioIndex = insertIndex;
    const [atInsert] = quill.getLeaf(insertIndex);
    if (!(atInsert instanceof CustomAudio)) {
      const [atNext] = quill.getLeaf(insertIndex + 1);
      if (atNext instanceof CustomAudio) {
        audioIndex = insertIndex + 1;
      }
    }
    ensureEditableLineAfter(audioIndex + 1, 'user');
  };

  quill.root.addEventListener('mousedown', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const audioWrapper = target.closest('.ql-audio-embed');
    if (audioWrapper) {
      if (target.tagName === 'AUDIO') return;
      const blot = Quill.find(audioWrapper);
      if (blot) {
        event.preventDefault();
        const afterIndex = quill.getIndex(blot) + blot.length();
        ensureEditableLineAfter(afterIndex, 'user');
      }
      return;
    }

    if (target === quill.root) {
      const lastChild = quill.root.lastElementChild;
      if (lastChild && lastChild.classList.contains('ql-audio-embed')) {
        const rect = lastChild.getBoundingClientRect();
        if (event.clientY >= rect.bottom - 2) {
          const blot = Quill.find(lastChild);
          if (blot) {
            event.preventDefault();
            const afterIndex = quill.getIndex(blot) + blot.length();
            ensureEditableLineAfter(afterIndex, 'user');
          }
        }
      }
    }
  });

  quill.root.addEventListener(
    'keydown',
    (event) => {
      if (
        event.key !== 'Enter' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      const audioWrapper =
        target instanceof Element ? target.closest('.ql-audio-embed') : null;
      let blot = audioWrapper ? Quill.find(audioWrapper) : null;

      if (!blot) {
        const range = quill.getSelection();
        if (range && range.length === 0) {
          const [leaf] = quill.getLeaf(range.index);
          if (leaf instanceof CustomAudio) {
            blot = leaf;
          }
        }
      }

      if (blot) {
        event.preventDefault();
        event.stopPropagation();
        const afterIndex = quill.getIndex(blot) + blot.length();
        const [nextLeaf] = quill.getLeaf(afterIndex);
        const BreakBlot = Quill.import('blots/break');
        if (
          afterIndex >= quill.getLength() ||
          nextLeaf instanceof CustomAudio ||
          nextLeaf instanceof CustomVideo ||
          (BreakBlot && nextLeaf instanceof BreakBlot)
        ) {
          ensureEditableLineAfter(afterIndex, 'user');
        } else {
          quill.insertText(afterIndex, '\n', 'user');
          quill.setSelection(afterIndex, 0, 'user');
          quill.focus();
        }
      }
    },
    true,
  );

  const imageUploadUrl = options.uploadUrl || '/program/upload-image';
  const audioUploadUrl =
    options.audioUploadUrl ||
    imageUploadUrl.replace(/\/upload-image(?:\?.*)?$/, '/upload-audio');

  const toolbar = quill.getModule('toolbar');
  if (toolbar) {
    const tableModule = quill.getModule('table');
    if (tableModule) {
      toolbar.addHandler('table', () => {
        const [table] = tableModule.getTable();
        if (table) {
          tableModule.insertRowBelow();
        } else {
          tableModule.insertTable(3, 3);
        }
      });
    }
  }
  if (toolbar && toolbar.container) {
    const lineHeightPicker = toolbar.container.querySelector('.ql-lineHeight, .ql-line-height');
    if (lineHeightPicker) {
      lineHeightPicker.setAttribute('title', 'Line Height');
      const label = lineHeightPicker.querySelector('.ql-picker-label');
      if (label) {
        label.setAttribute('title', 'Line Height');
      }
    }
  }

  if (toolbar && toolbar.container) {
    const audioButton = toolbar.container.querySelector('.ql-audio');
    const recordButton = toolbar.container.querySelector('.ql-record-audio');
    const micIcon =
      '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 11a2.25 2.25 0 0 0 2.25-2.25v-4.5a2.25 2.25 0 0 0-4.5 0v4.5A2.25 2.25 0 0 0 9 11Z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.25 8.75a3.75 3.75 0 0 0 7.5 0M9 12.5v2.25m-2.25 0h4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    const stopIcon =
      '<svg viewBox="0 0 18 18" aria-hidden="true"><rect x="4" y="4" width="10" height="10" rx="1" fill="currentColor"/></svg>';

    if (audioButton) {
      audioButton.innerHTML =
        '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M7 3.5v8.25a2.25 2.25 0 1 1-1.5-2.12V5l7.5-1.5v6.75a2.25 2.25 0 1 1-1.5-2.12V2L7 3.5Z" fill="currentColor"/></svg>';
      audioButton.title = 'Upload voice note';
      audioButton.setAttribute('aria-label', 'Upload voice note');
    }

    const setRecordingState = (isRecording) => {
      if (!recordButton) return;
      recordButton.innerHTML = isRecording ? stopIcon : micIcon;
      recordButton.title = isRecording
        ? 'Stop recording'
        : 'Record voice note';
      recordButton.setAttribute('aria-label', recordButton.title);
      recordButton.classList.toggle('ql-recording', isRecording);
    };
    setRecordingState(false);

    const showAudioError = (message) => {
      if (typeof window.showErrorToast === 'function') {
        window.showErrorToast('Voice note', message);
      } else {
        alert(message);
      }
    };

    const showImageError = (message) => {
      if (typeof window.showErrorToast === 'function') {
        window.showErrorToast('Gagal Mengunggah Gambar', message);
      } else if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('toast:error', {
            detail: { title: 'Gagal Mengunggah Gambar', description: message },
          }),
        );
      } else {
        alert(message);
      }
    };

    const uploadAudioFile = async (file) => {
      const check = validateEditorAudioFile(file);
      if (!check.valid) {
        showAudioError(check.message);
        return null;
      }

      const formData = new FormData();
      formData.append('audio', file);

      try {
        const response = await fetch(audioUploadUrl, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: formData,
        });
        const result = await response.json().catch(() => null);
        const url =
          result?.file?.url ||
          result?.url ||
          result?.uploadedAudioUrls?.[0];

        if (!response.ok || !url) {
          throw new Error(
            result?.message ||
              'Voice note upload failed. Use a supported audio format under 20 MB.',
          );
        }

        return url;
      } catch (error) {
        showAudioError(
          error instanceof Error
            ? error.message
            : 'Voice note upload failed. Please try again.',
        );
        return null;
      }
    };

    const openAudioUploadModal = () => {
      const savedRange = quill.getSelection() || {
        index: Math.max(0, quill.getLength() - 1),
        length: 0,
      };
      let selectedFile = null;
      let previewUrl = null;
      let isUploading = false;

      const backdrop = document.createElement('div');
      backdrop.className = 'ka-voice-modal-backdrop';
      backdrop.innerHTML = `
        <div class="ka-voice-modal" role="dialog" aria-modal="true" aria-labelledby="ka-voice-modal-title">
          <div class="ka-voice-modal-header">
            <div class="ka-voice-modal-title-wrap">
              <span class="ka-voice-modal-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
                  <line x1="12" y1="19" x2="12" y2="22"></line>
                </svg>
              </span>
              <div>
                <h3 id="ka-voice-modal-title" class="ka-voice-modal-title">Upload Voice Note</h3>
                <p class="ka-voice-modal-subtitle">Attach an audio recording to your content</p>
              </div>
            </div>
            <button type="button" class="ka-voice-modal-close" aria-label="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-4 h-4">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div class="ka-voice-modal-body">
            <input type="file" class="ka-voice-modal-file-input" accept="audio/aac,audio/mp4,audio/mpeg,audio/ogg,audio/wav,audio/webm,.aac,.m4a,.mp3,.oga,.ogg,.wav,.webm" hidden />
            <div class="ka-voice-dropzone" tabindex="0" role="button" aria-label="Choose audio file">
              <span class="ka-voice-dropzone-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="w-5 h-5">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="17 8 12 3 7 8"></polyline>
                  <line x1="12" y1="3" x2="12" y2="15"></line>
                </svg>
              </span>
              <p class="ka-voice-dropzone-title">Drag &amp; Drop your voice note here or click to browse</p>
              <p class="ka-voice-dropzone-hint">MP3, WAV, OGG, M4A, AAC, or WEBM &middot; Max 20 MB</p>
              <span class="ka-voice-dropzone-btn">Choose Audio File</span>
            </div>
            <div class="ka-voice-preview-card" hidden>
              <div class="ka-voice-preview-top">
                <div class="ka-voice-preview-meta">
                  <span class="ka-voice-preview-name"></span>
                  <span class="ka-voice-preview-size"></span>
                </div>
                <div class="ka-voice-preview-actions">
                  <button type="button" class="ka-voice-btn-change">Change</button>
                  <button type="button" class="ka-voice-btn-remove">Remove</button>
                </div>
              </div>
              <div class="ka-voice-preview-player-slot"></div>
            </div>
            <div class="ka-voice-error" hidden></div>
          </div>
          <div class="ka-voice-modal-footer">
            <button type="button" class="ka-voice-btn-cancel">Cancel</button>
            <button type="button" class="ka-voice-btn-insert" disabled>Insert Voice Note</button>
          </div>
        </div>
      `;

      document.body.appendChild(backdrop);

      const fileInput = backdrop.querySelector('.ka-voice-modal-file-input');
      const dropzone = backdrop.querySelector('.ka-voice-dropzone');
      const previewCard = backdrop.querySelector('.ka-voice-preview-card');
      const previewName = backdrop.querySelector('.ka-voice-preview-name');
      const previewSize = backdrop.querySelector('.ka-voice-preview-size');
      const playerSlot = backdrop.querySelector('.ka-voice-preview-player-slot');
      const errorBox = backdrop.querySelector('.ka-voice-error');
      const closeBtn = backdrop.querySelector('.ka-voice-modal-close');
      const cancelBtn = backdrop.querySelector('.ka-voice-btn-cancel');
      const insertBtn = backdrop.querySelector('.ka-voice-btn-insert');
      const changeBtn = backdrop.querySelector('.ka-voice-btn-change');
      const removeBtn = backdrop.querySelector('.ka-voice-btn-remove');

      const cleanup = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        document.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
      };

      const onKeyDown = (event) => {
        if (event.key === 'Escape' && !isUploading) cleanup();
      };
      document.addEventListener('keydown', onKeyDown);

      const setError = (msg) => {
        if (!errorBox) return;
        if (msg) {
          errorBox.textContent = msg;
          errorBox.hidden = false;
          dropzone.classList.add('has-error');
        } else {
          errorBox.textContent = '';
          errorBox.hidden = true;
          dropzone.classList.remove('has-error');
        }
      };

      const clearSelection = () => {
        selectedFile = null;
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
          previewUrl = null;
        }
        if (fileInput) fileInput.value = '';
        if (playerSlot) playerSlot.innerHTML = '';
        previewCard.hidden = true;
        dropzone.hidden = false;
        insertBtn.disabled = true;
      };

      const selectFile = (file) => {
        if (!file) return;
        const check = validateEditorAudioFile(file);
        if (!check.valid) {
          clearSelection();
          setError(check.message);
          return;
        }
        setError('');
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        selectedFile = file;
        previewUrl = URL.createObjectURL(file);
        previewName.textContent = file.name;
        previewSize.textContent = formatEditorFileSize(file.size);
        if (playerSlot) {
          playerSlot.innerHTML = '';
          const audioEl = document.createElement('audio');
          audioEl.controls = true;
          audioEl.preload = 'metadata';
          audioEl.src = previewUrl;
          audioEl.dataset.audioLabel = file.name;
          playerSlot.appendChild(audioEl);
          if (typeof window.initThemedAudioPlayers === 'function') {
            window.initThemedAudioPlayers(playerSlot);
          }
        }
        dropzone.hidden = true;
        previewCard.hidden = false;
        insertBtn.disabled = false;
      };

      dropzone.addEventListener('click', () => fileInput?.click());
      dropzone.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          fileInput?.click();
        }
      });
      dropzone.addEventListener('dragover', (event) => {
        event.preventDefault();
        dropzone.classList.add('is-dragging');
      });
      dropzone.addEventListener('dragleave', (event) => {
        event.preventDefault();
        dropzone.classList.remove('is-dragging');
      });
      dropzone.addEventListener('drop', (event) => {
        event.preventDefault();
        dropzone.classList.remove('is-dragging');
        const file = event.dataTransfer?.files?.[0];
        if (file) selectFile(file);
      });

      fileInput?.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        if (file) selectFile(file);
      });

      changeBtn?.addEventListener('click', () => fileInput?.click());
      removeBtn?.addEventListener('click', () => {
        setError('');
        clearSelection();
      });

      closeBtn?.addEventListener('click', () => {
        if (!isUploading) cleanup();
      });
      cancelBtn?.addEventListener('click', () => {
        if (!isUploading) cleanup();
      });
      backdrop.addEventListener('click', (event) => {
        if (event.target === backdrop && !isUploading) cleanup();
      });

      insertBtn?.addEventListener('click', async () => {
        if (!selectedFile || isUploading) return;
        isUploading = true;
        insertBtn.disabled = true;
        cancelBtn.disabled = true;
        insertBtn.textContent = 'Uploading...';
        const url = await uploadAudioFile(selectedFile);
        isUploading = false;
        if (url) {
          cleanup();
          insertAudioEmbed(url, savedRange);
        } else {
          insertBtn.disabled = false;
          cancelBtn.disabled = false;
          insertBtn.textContent = 'Insert Voice Note';
        }
      });
    };

    if (toolbar) {
      if (options.uploadUrl) toolbar.addHandler('image', () => {
        const input = document.createElement('input');
        input.setAttribute('type', 'file');
        const isPortfolio = String(options.uploadUrl || '').includes('/portfolio/');
        input.setAttribute(
          'accept',
          isPortfolio
            ? 'image/jpeg,image/png,image/jpg'
            : 'image/jpeg,image/png,image/jpg,image/gif,image/webp',
        );
        input.onchange = async () => {
          const file = input.files && input.files[0];
          if (!file) return;

          const check = validateEditorImageFile(file, options.uploadUrl);
          if (!check.valid) {
            showImageError(check.message);
            return;
          }

          const formData = new FormData();
          formData.append('image', file);

          try {
            const res = await fetch(options.uploadUrl, {
              method: 'POST',
              headers: {
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
              },
              body: formData,
            });
            const result = await res.json().catch(() => null);
            const url =
              result?.file?.url ||
              result?.url ||
              (result?.uploadedImageUrls && result.uploadedImageUrls[0]);

            if (res.ok && url) {
              const range = quill.getSelection(true) || { index: quill.getLength() };
              quill.insertEmbed(range.index, 'image', url);
              quill.setSelection(range.index + 1);
            } else {
              const errorMsg =
                result?.message ||
                (res.status === 401 || res.status === 403
                  ? 'Sesi login telah berakhir. Silakan login kembali.'
                  : 'Gagal mengunggah gambar. Pastikan format JPG/PNG/WEBP/GIF dan ukuran file di bawah 10MB.');
              console.error('Upload failed:', result || res.statusText);
              showImageError(errorMsg);
            }
          } catch (err) {
            console.error('Upload error:', err);
            showImageError(
              'Terjadi kesalahan koneksi saat mengunggah gambar. Silakan periksa koneksi atau coba lagi.',
            );
          }
        };
        input.click();
      });

      toolbar.addHandler('audio', () => {
        openAudioUploadModal();
      });

      let mediaRecorder = null;
      let audioStream = null;
      let recordingChunks = [];
      let recordingError = '';
      let discardRecording = false;
      let recordingTimerId = null;
      let recordingSeconds = 0;

      const recBar = document.createElement('div');
      recBar.className = 'ka-rec-bar';
      recBar.hidden = true;
      recBar.innerHTML = `
        <div class="ka-rec-bar-left">
          <span class="ka-rec-dot"></span>
          <span class="ka-rec-status">Recording voice note</span>
          <span class="ka-rec-timer">00:00</span>
          <span class="ka-rec-limit">&middot; Max 20 MB</span>
        </div>
        <div class="ka-rec-bar-actions">
          <button type="button" class="ka-rec-cancel">Cancel</button>
          <button type="button" class="ka-rec-stop">Stop &amp; Insert</button>
        </div>
      `;
      toolbar.container.insertAdjacentElement('afterend', recBar);

      const recStatusEl = recBar.querySelector('.ka-rec-status');
      const recTimerEl = recBar.querySelector('.ka-rec-timer');
      const recCancelBtn = recBar.querySelector('.ka-rec-cancel');
      const recStopBtn = recBar.querySelector('.ka-rec-stop');

      const stopRecordingTimer = () => {
        if (recordingTimerId) {
          clearInterval(recordingTimerId);
          recordingTimerId = null;
        }
      };

      const resetRecordingBar = () => {
        stopRecordingTimer();
        recordingSeconds = 0;
        if (recTimerEl) recTimerEl.textContent = '00:00';
        if (recStatusEl) recStatusEl.textContent = 'Recording voice note';
        if (recStopBtn) {
          recStopBtn.disabled = false;
          recStopBtn.textContent = 'Stop & Insert';
        }
        if (recCancelBtn) recCancelBtn.disabled = false;
        recBar.classList.remove('is-uploading');
        recBar.hidden = true;
      };

      recStopBtn?.addEventListener('click', () => {
        if (mediaRecorder?.state === 'recording') {
          discardRecording = false;
          mediaRecorder.stop();
        }
      });

      recCancelBtn?.addEventListener('click', () => {
        if (mediaRecorder?.state === 'recording') {
          discardRecording = true;
          mediaRecorder.stop();
        } else {
          resetRecordingBar();
        }
      });

      toolbar.addHandler('record-audio', () => {
        if (mediaRecorder?.state === 'recording') {
          discardRecording = false;
          mediaRecorder.stop();
          return;
        }

        if (!window.isSecureContext) {
          showAudioError('Microphone recording requires HTTPS or localhost.');
          return;
        }
        if (
          !navigator.mediaDevices?.getUserMedia ||
          typeof MediaRecorder === 'undefined'
        ) {
          showAudioError(
            'This browser does not support microphone recording.',
          );
          return;
        }

        const startRecording = async () => {
          try {
            audioStream = await navigator.mediaDevices.getUserMedia({
              audio: true,
            });
            const formats = [
              'audio/webm;codecs=opus',
              'audio/webm',
              'audio/mp4',
              'audio/ogg',
            ];
            const mimeType = formats.find((type) =>
              typeof MediaRecorder.isTypeSupported === 'function' &&
              MediaRecorder.isTypeSupported(type),
            );
            mediaRecorder = mimeType
              ? new MediaRecorder(audioStream, { mimeType })
              : new MediaRecorder(audioStream);
            recordingChunks = [];
            recordingError = '';
            discardRecording = false;
            recordingSeconds = 0;

            mediaRecorder.ondataavailable = (event) => {
              if (event.data.size > 0) recordingChunks.push(event.data);
              const size = recordingChunks.reduce(
                (total, chunk) => total + chunk.size,
                0,
              );
              if (size > MAX_EDITOR_AUDIO_BYTES) {
                recordingError = 'Recording exceeds the 20 MB limit.';
                mediaRecorder?.stop();
              }
            };
            mediaRecorder.onerror = () => {
              recordingError =
                'Recording failed. Check microphone access and try again.';
              mediaRecorder?.stop();
            };
            mediaRecorder.onstop = async () => {
              const recorder = mediaRecorder;
              const chunks = recordingChunks;
              const wasDiscarded = discardRecording;
              const recordedType = (
                recorder?.mimeType ||
                chunks[0]?.type ||
                mimeType ||
                'audio/webm'
              )
                .split(';')[0]
                .toLowerCase();
              const blob = new Blob(chunks, { type: recordedType });
              audioStream?.getTracks().forEach((track) => track.stop());
              audioStream = null;
              mediaRecorder = null;
              recordingChunks = [];
              discardRecording = false;
              setRecordingState(false);
              stopRecordingTimer();

              if (wasDiscarded) {
                resetRecordingBar();
                return;
              }
              if (recordingError) {
                resetRecordingBar();
                showAudioError(recordingError);
                recordingError = '';
                return;
              }
              if (!blob.size) {
                resetRecordingBar();
                showAudioError('No audio was recorded. Please try again.');
                return;
              }

              const extension =
                recordedType === 'audio/mp4'
                  ? 'm4a'
                  : recordedType === 'audio/ogg'
                    ? 'ogg'
                    : recordedType === 'audio/aac'
                      ? 'aac'
                      : 'webm';
              const file = new File([blob], `voice-note.${extension}`, {
                type: recordedType,
              });

              recBar.classList.add('is-uploading');
              if (recStatusEl) recStatusEl.textContent = 'Uploading voice note...';
              if (recStopBtn) {
                recStopBtn.disabled = true;
                recStopBtn.textContent = 'Uploading...';
              }
              if (recCancelBtn) recCancelBtn.disabled = true;

              const url = await uploadAudioFile(file);
              resetRecordingBar();
              if (url) {
                insertAudioEmbed(url);
              }
            };
            mediaRecorder.start(1000);
            setRecordingState(true);
            recBar.hidden = false;
            if (recTimerEl) recTimerEl.textContent = '00:00';
            recordingTimerId = setInterval(() => {
              recordingSeconds += 1;
              if (recTimerEl) {
                recTimerEl.textContent = formatRecordingTimer(recordingSeconds);
              }
            }, 1000);
          } catch (error) {
            audioStream?.getTracks().forEach((track) => track.stop());
            audioStream = null;
            mediaRecorder = null;
            setRecordingState(false);
            resetRecordingBar();
            showAudioError(
              error instanceof DOMException &&
                error.name === 'NotAllowedError'
                ? 'Microphone access was denied. Allow access and try again.'
                : 'Unable to start recording. Check microphone access.',
            );
          }
        };

        void startRecording();
      });
    }
  }

  if (options.initialContent) {
    let html = editorJsBlocksToHtml(options.initialContent);
    if (html) {
      if (typeof html === 'string') {
        html = normalizeHtmlVideos(html);
      }
      quill.clipboard.dangerouslyPasteHTML(html);
    }
  }

  return quill;
}

export function normalizeHtmlVideos(html) {
  if (!html) return '';
  return html.replace(/<iframe([^>]*?)src=["']([^"']+)["']([^>]*?)>/gi, (match, before, src, after) => {
    const embedUrl = normalizeVideoEmbedUrl(src);
    if (!embedUrl) return '';
    return '<iframe' + before + 'src="' + embedUrl + '"' + after + '>';
  });
}

export function renderContentToHtml(raw, emptyMessage = '') {
  if (!raw) return emptyMessage ? `<p class="text-[#737373] italic">${emptyMessage}</p>` : '';
  let parsed = raw;
  while (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    try {
      const next = JSON.parse(trimmed);
      parsed = next;
    } catch (e) {
      parsed = trimmed;
      break;
    }
  }
  if (parsed && Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
    return editorJsBlocksToHtml(parsed);
  }
  if (typeof parsed === 'string' && /<\/?[a-z][\s\S]*>/i.test(parsed)) {
    return normalizeHtmlVideos(parsed.replace(/&nbsp;/g, ' ').replace(/\u00A0/g, ' '));
  }
  if (typeof parsed === 'string' && parsed.trim()) {
    return `<div class="whitespace-pre-line">${parsed}</div>`;
  }
  return emptyMessage ? `<p class="text-[#737373] italic">${emptyMessage}</p>` : '';
}

export function quillEditorContainer(config = {}) {
  return {
    quill: null,
    init() {
      const start = () => {
        if (!window.QuillEditor) {
          setTimeout(start, 50);
          return;
        }
        let initialContent = config.value;
        const scriptEl = document.getElementById(config.holderId + '_bootstrap_value');
        if (scriptEl && scriptEl.textContent) {
          try {
            initialContent = JSON.parse(scriptEl.textContent.trim());
          } catch (e) {
            initialContent = scriptEl.textContent.trim();
          }
        }
        if (typeof initialContent === 'string') {
          try {
            const second = JSON.parse(initialContent);
            if (typeof second === 'string' || (typeof second === 'object' && second !== null)) {
              initialContent = second;
            }
          } catch (e) {}
        }
        this.quill = window.QuillEditor.create(config.holderId, {
          placeholder: config.placeholder || 'Write your content here...',
          uploadUrl: config.uploadUrl || '/program/upload-image',
          initialContent,
        });
        const form = this.$el.closest('form');
        const sync = () => {
          const input = this.$refs?.input || document.getElementById(config.inputId);
          if (input && this.quill) {
            input.value = window.QuillEditor.getHtml(this.quill);
          }
        };
        if (this.quill) {
          this.quill.on('text-change', sync);
          sync();
        }
        if (form) {
          form.addEventListener('submit', sync);
        }
      };
      start();
    },
  };
}

export function contentPreviewContainer(rawContent, emptyMessage = '') {
  return {
    renderedHtml: '',
    init() {
      const render = () => {
        let content = rawContent;
        if (typeof content === 'string' && document.getElementById(content)) {
          content = document.getElementById(content).textContent;
        }
        this.renderedHtml = renderContentToHtml(content, emptyMessage);
      };
      render();
      if (!this.renderedHtml && typeof rawContent === 'string') {
        setTimeout(render, 50);
      }
    },
  };
}

window.Quill = Quill;
window.quillEditorContainer = quillEditorContainer;
window.contentPreviewContainer = contentPreviewContainer;
window.finalAssignmentContentRenderer = (sourceId, emptyMessage) => contentPreviewContainer(sourceId, emptyMessage);
window.QuillEditor = {
  create: createQuillEditor,
  blocksToHtml: editorJsBlocksToHtml,
  renderToHtml: renderContentToHtml,
  normalizeHtmlVideos,
  getHtml: (quill) => {
    if (!quill) return '';
    const raw = quill.getSemanticHTML ? quill.getSemanticHTML() : quill.root.innerHTML;
    if (raw === '<p><br></p>') return '';
    return raw.replace(/&nbsp;/g, ' ').replace(/\u00A0/g, ' ');
  },
  LineHeightStyle,
  LINE_HEIGHT_WHITELIST,
  normalizeVideoEmbedUrl,
};
