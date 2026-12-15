const { ipcRenderer } = require('electron');

let config = {
  autoTranslateIncoming: true,
  agentLang: 'zh-CN',
  customerLang: 'auto'
};

let lastDetectedCustomerLang = 'en';
let isInitialLoad = true;
const recentNotifiedTexts = new Set();

async function initConfig() {
  config = await ipcRenderer.invoke('get-config');
}

ipcRenderer.on('config-updated', (_e, newCfg) => {
  config = newCfg;
  updateComposerBarLabel();
});

function injectNotificationHook() {
  const script = document.createElement('script');
  script.textContent = `
    (function() {
      if (window.__cwNotifHooked) return;
      window.__cwNotifHooked = true;
      const OrigNotification = window.Notification;
      if (!OrigNotification) return;
      function WrappedNotification(title, options) {
        window.dispatchEvent(new CustomEvent('cw-web-notification', {
          detail: { title: title || '', body: (options && options.body) || '' }
        }));
        return { close: function() {} };
      }
      WrappedNotification.permission = 'granted';
      WrappedNotification.requestPermission = function() {
        return Promise.resolve('granted');
      };
      window.Notification = WrappedNotification;
    })();
  `;
  (document.head || document.documentElement).appendChild(script);
  script.remove();
}

window.addEventListener('cw-web-notification', (e) => {
  const { title, body } = e.detail || {};
  if (body) recentNotifiedTexts.add(body.trim());
  ipcRenderer.send('show-notification', {
    title,
    body,
    shouldTranslate: true
  });
});

function injectStyles() {
  if (document.getElementById('cw-translator-styles')) return;
  const style = document.createElement('style');
  style.id = 'cw-translator-styles';
  style.textContent = `
    .cw-tr-box {
      margin-top: 6px;
      padding: 6px 10px;
      border-radius: 8px;
      background: rgba(31, 147, 255, 0.08);
      border-left: 3px solid #1f93ff;
      font-size: 13px;
      line-height: 1.45;
      color: inherit;
      word-break: break-word;
    }
    .cw-tr-badge {
      display: inline-block;
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 4px;
      background: #1f93ff;
      color: #fff;
      margin-right: 6px;
      vertical-align: middle;
      text-transform: uppercase;
    }
    .cw-tr-manual-btn {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      margin-top: 4px;
      padding: 2px 7px;
      font-size: 11px;
      border-radius: 4px;
      border: 1px solid rgba(128,128,128,0.3);
      background: transparent;
      color: inherit;
      opacity: 0.65;
      cursor: pointer;
      transition: opacity 0.15s;
    }
    .cw-tr-manual-btn:hover {
      opacity: 1;
      border-color: #1f93ff;
      color: #1f93ff;
    }
    #cw-composer-bar {
      position: fixed;
      right: 20px;
      bottom: 14px;
      z-index: 99999;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.92);
      color: #f8fafc;
      box-shadow: 0 6px 20px rgba(0,0,0,0.25);
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      backdrop-filter: blur(8px);
    }
    #cw-composer-bar button {
      border: none;
      border-radius: 6px;
      padding: 5px 10px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: filter 0.15s;
    }
    #cw-composer-bar button:hover {
      filter: brightness(1.1);
    }
    #cw-btn-translate {
      background: #1f93ff;
      color: #fff;
    }
    #cw-btn-translate-send {
      background: #10b981;
      color: #fff;
    }
    #cw-lang-pill {
      padding: 3px 7px;
      border-radius: 5px;
      background: rgba(255,255,255,0.12);
      color: #cbd5e1;
      font-size: 11px;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function getComposerElement() {
  const selectors = [
    '.reply-box .ProseMirror[contenteditable="true"]',
    '.reply-box textarea',
    '[data-testid="reply-editor"] [contenteditable="true"]',
    '.ProseMirror[contenteditable="true"]',
    'textarea.message-input'
  ];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el && el.offsetParent !== null) return el;
  }
  return null;
}

function getComposerText(el) {
  if (!el) return '';
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    return el.value || '';
  }
  return el.innerText || el.textContent || '';
}

function setComposerText(el, text) {
  if (!el) return;
  el.focus();
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
    if (proto && proto.set) {
      proto.set.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    document.execCommand('selectAll', false, null);
    const inserted = document.execCommand('insertText', false, text);
    if (!inserted) {
      el.innerText = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    }
  }
}

function triggerSendButton() {
  const sendSelectors = [
    '.reply-box button[type="submit"]',
    'button.send-button',
    '[data-testid="send-button"]',
    '.reply-box .button--send'
  ];
  for (const sel of sendSelectors) {
    const btn = document.querySelector(sel);
    if (btn && !btn.disabled) {
      btn.click();
      return true;
    }
  }
  return false;
}

function getTargetCustomerLang() {
  if (config.customerLang && config.customerLang !== 'auto') {
    return config.customerLang;
  }
  return lastDetectedCustomerLang || 'en';
}

function updateComposerBarLabel() {
  const pill = document.getElementById('cw-lang-pill');
  if (pill) {
    const target = getTargetCustomerLang().toUpperCase();
    pill.textContent = `${config.agentLang} ⇄ ${target}`;
  }
}

async function handleTranslateComposer(andSend = false) {
  const el = getComposerElement();
  if (!el) return;
  const text = getComposerText(el).trim();
  if (!text) return;

  const btn = document.getElementById(andSend ? 'cw-btn-translate-send' : 'cw-btn-translate');
  const origLabel = btn ? btn.textContent : '';
  if (btn) btn.textContent = '翻译中...';

  try {
    const targetLang = getTargetCustomerLang();
    const res = await ipcRenderer.invoke('translate-text', {
      text,
      sourceLang: config.agentLang || 'auto',
      targetLang
    });
    if (res && res.translatedText) {
      setComposerText(el, res.translatedText);
      if (andSend) {
        setTimeout(() => triggerSendButton(), 120);
      }
    }
  } finally {
    if (btn) btn.textContent = origLabel;
  }
}

function ensureComposerBar() {
  const composer = getComposerElement();
  let bar = document.getElementById('cw-composer-bar');
  if (!composer) {
    if (bar) bar.style.display = 'none';
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'cw-composer-bar';
    bar.innerHTML = `
      <span id="cw-lang-pill"></span>
      <button id="cw-btn-translate" title="Alt+T">🌐 翻译</button>
      <button id="cw-btn-translate-send" title="Ctrl+Shift+Enter">🚀 翻译并发送</button>
    `;
    document.body.appendChild(bar);
    document.getElementById('cw-btn-translate').addEventListener('click', () => handleTranslateComposer(false));
    document.getElementById('cw-btn-translate-send').addEventListener('click', () => handleTranslateComposer(true));
  }
  bar.style.display = 'flex';
  updateComposerBarLabel();
}

function findMessageTextNodes() {
  const candidates = document.querySelectorAll(
    '.message-text__wrap .text-content, .message-text--wrap, [class*="message-text"] .prose, .conversation-panel li .text-content'
  );
  return Array.from(candidates);
}

function isIncomingMessage(el) {
  const row = el.closest('li, .message-wrap, [class*="message-row"], .left, .right, .is-incoming, .is-outgoing');
  if (!row) return true;
  const cls = row.className || '';
  if (cls.includes('is-outgoing') || cls.includes('right')) return false;
  if (cls.includes('is-incoming') || cls.includes('left')) return true;
  return true;
}

async function translateMessageElement(el, force = false) {
  if (el.dataset.cwTranslating === '1') return;
  if (!force && el.dataset.cwTranslated === '1') return;

  const rawText = (el.innerText || el.textContent || '').trim();
  if (!rawText || rawText.length < 1) return;

  el.dataset.cwTranslating = '1';
  try {
    const incoming = isIncomingMessage(el);
    const targetLang = incoming ? (config.agentLang || 'zh-CN') : getTargetCustomerLang();
    const res = await ipcRenderer.invoke('translate-text', {
      text: rawText,
      sourceLang: 'auto',
      targetLang
    });

    if (res && res.translatedText) {
      if (incoming && res.detectedLang && res.detectedLang !== 'auto') {
        lastDetectedCustomerLang = res.detectedLang;
        updateComposerBarLabel();
      }
      const sameText = res.translatedText.toLowerCase() === rawText.toLowerCase();
      if (!sameText || force) {
        let box = el.parentElement.querySelector('.cw-tr-box');
        if (!box) {
          box = document.createElement('div');
          box.className = 'cw-tr-box';
          el.insertAdjacentElement('afterend', box);
        }
        const fromLabel = (res.detectedLang || 'auto').toUpperCase();
        const toLabel = targetLang.toUpperCase();
        box.innerHTML = `<span class="cw-tr-badge">${fromLabel}→${toLabel}</span><span class="cw-tr-text"></span>`;
        box.querySelector('.cw-tr-text').textContent = res.translatedText;
      }
      el.dataset.cwTranslated = '1';
    }
  } finally {
    el.dataset.cwTranslating = '0';
  }
}

function scanMessages() {
  ensureComposerBar();
  const nodes = findMessageTextNodes();
  for (const el of nodes) {
    if (el.closest('.reply-box, .ProseMirror')) continue;

    if (!el.dataset.cwHasBtn) {
      el.dataset.cwHasBtn = '1';
      const btn = document.createElement('button');
      btn.className = 'cw-tr-manual-btn';
      btn.type = 'button';
      btn.textContent = '🌐 译';
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        translateMessageElement(el, true);
      });
      el.insertAdjacentElement('afterend', btn);
    }

    if (!el.dataset.cwTranslated) {
      const incoming = isIncomingMessage(el);
      const text = (el.innerText || '').trim();

      if (incoming && config.autoTranslateIncoming) {
        translateMessageElement(el, false);
      } else {
        el.dataset.cwTranslated = '1';
      }

      if (!isInitialLoad && incoming && text && !document.hasFocus() && !recentNotifiedTexts.has(text)) {
        recentNotifiedTexts.add(text);
        if (recentNotifiedTexts.size > 100) recentNotifiedTexts.clear();
        ipcRenderer.send('show-notification', {
          title: 'Chatwoot 新客户消息',
          body: text,
          shouldTranslate: true
        });
      }
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 't' || e.key === 'T')) {
    e.preventDefault();
    handleTranslateComposer(false);
  } else if (e.ctrlKey && e.shiftKey && e.key === 'Enter') {
    e.preventDefault();
    handleTranslateComposer(true);
  }
});

window.addEventListener('DOMContentLoaded', async () => {
  await initConfig();
  injectNotificationHook();
  injectStyles();

  let timer = null;
  const observer = new MutationObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(scanMessages, 250);
  });
  observer.observe(document.body, { childList: true, subtree: true });

  setTimeout(() => {
    scanMessages();
    isInitialLoad = false;
  }, 2500);
});
