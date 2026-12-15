const { ipcRenderer } = require('electron');

let config = { autoTranslateIncoming: true, agentLang: 'zh-CN', customerLang: 'auto' };
let lastDetectedCustomerLang = 'en';
let isInitialLoad = true;
const recentNotifiedTexts = new Set();

async function initConfig() { config = await ipcRenderer.invoke('get-config'); }
ipcRenderer.on('config-updated', (_e, newCfg) => { config = newCfg; updateComposerBarLabel(); });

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
      WrappedNotification.requestPermission = function() { return Promise.resolve('granted'); };
      window.Notification = WrappedNotification;
    })();
  `;
  (document.head || document.documentElement).appendChild(script);
  script.remove();
}

window.addEventListener('cw-web-notification', (e) => {
  const { title, body } = e.detail || {};
  if (body) recentNotifiedTexts.add(body.trim());
  ipcRenderer.send('show-notification', { title, body, shouldTranslate: true });
});

function injectStyles() {
  if (document.getElementById('cw-translator-styles')) return;
  const style = document.createElement('style');
  style.id = 'cw-translator-styles';
  style.textContent = `
    .cw-tr-box { margin-top: 6px; padding: 6px 10px; border-radius: 8px; background: rgba(31, 147, 255, 0.10); border-left: 3px solid #1f93ff; font-size: 13px; line-height: 1.45; color: #0f172a; word-break: break-word; }
    .cw-tr-badge { display: inline-block; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 4px; background: #1f93ff; color: #fff; margin-right: 6px; vertical-align: middle; text-transform: uppercase; }
    .cw-tr-manual-btn { display: inline-flex; align-items: center; gap: 3px; margin-top: 4px; padding: 2px 7px; font-size: 11px; border-radius: 4px; border: 1px solid rgba(128,128,128,0.35); background: rgba(255,255,255,0.6); color: #334155; cursor: pointer; }
    .cw-tr-manual-btn:hover { border-color: #1f93ff; color: #1f93ff; }
    #cw-composer-bar { position: fixed; right: 20px; bottom: 14px; z-index: 99999; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 10px; background: rgba(15, 23, 42, 0.94); color: #f8fafc; box-shadow: 0 6px 20px rgba(0,0,0,0.25); font-family: system-ui, sans-serif; font-size: 12px; }
    #cw-composer-bar button { border: none; border-radius: 6px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer; }
    #cw-btn-translate { background: #1f93ff; color: #fff; }
    #cw-btn-translate-send { background: #10b981; color: #fff; }
    #cw-lang-pill { padding: 3px 7px; border-radius: 5px; background: rgba(255,255,255,0.12); color: #cbd5e1; font-size: 11px; }
    #cw-tr-status { color: #fbbf24; font-size: 11px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `;
  (document.head || document.documentElement).appendChild(style);
}

function getComposerElement() {
  for (const sel of ['.reply-box .ProseMirror[contenteditable="true"]', '.reply-box textarea', '[data-testid="reply-editor"] [contenteditable="true"]', '.ProseMirror[contenteditable="true"]', 'textarea.message-input']) {
    const el = document.querySelector(sel);
    if (el && el.offsetParent !== null) return el;
  }
  return null;
}
function getComposerText(el) {
  if (!el) return '';
  return (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') ? (el.value || '') : (el.innerText || el.textContent || '');
}
function setComposerText(el, text) {
  if (!el) return;
  el.focus();
  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    const proto = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value');
    if (proto && proto.set) proto.set.call(el, text); else el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  } else {
    const sel = window.getSelection(); const range = document.createRange();
    range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
    if (!document.execCommand('insertText', false, text)) {
      el.innerText = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    }
  }
}
function triggerSendButton() {
  for (const sel of ['.reply-box button[type="submit"]', 'button.send-button', '[data-testid="send-button"]', '.reply-box .button--send', 'button[title*="Enter"]']) {
    const btn = document.querySelector(sel);
    if (btn && !btn.disabled) { btn.click(); return true; }
  }
  return false;
}
function getTargetCustomerLang() {
  return (config.customerLang && config.customerLang !== 'auto') ? config.customerLang : (lastDetectedCustomerLang || 'en');
}
function updateComposerBarLabel(statusText = '') {
  const pill = document.getElementById('cw-lang-pill');
  if (pill) pill.textContent = `${config.agentLang} ⇄ ${getTargetCustomerLang().toUpperCase()}`;
  const st = document.getElementById('cw-tr-status');
  if (st) st.textContent = statusText;
}

async function handleTranslateComposer(andSend = false) {
  const el = getComposerElement();
  if (!el) return;
  const text = getComposerText(el).trim();
  if (!text) return;
  const btn = document.getElementById(andSend ? 'cw-btn-translate-send' : 'cw-btn-translate');
  const orig = btn ? btn.textContent : '';
  if (btn) btn.textContent = '翻译中...';
  updateComposerBarLabel('');
  try {
    const res = await ipcRenderer.invoke('translate-text', { text, sourceLang: config.agentLang || 'auto', targetLang: getTargetCustomerLang() });
    if (res && res.error) { updateComposerBarLabel(`⚠️ ${res.error}`); return; }
    if (res && res.translatedText) {
      setComposerText(el, res.translatedText);
      if (andSend) setTimeout(() => triggerSendButton(), 150);
    }
  } finally {
    if (btn) btn.textContent = orig;
  }
}

function ensureComposerBar() {
  const composer = getComposerElement();
  let bar = document.getElementById('cw-composer-bar');
  if (!composer) { if (bar) bar.style.display = 'none'; return; }
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'cw-composer-bar';
    bar.innerHTML = `<span id="cw-tr-status"></span><span id="cw-lang-pill"></span><button id="cw-btn-translate" title="Alt+T">🌐 翻译</button><button id="cw-btn-translate-send" title="Ctrl+Shift+Enter">🚀 翻译并发送</button>`;
    document.body.appendChild(bar);
    document.getElementById('cw-btn-translate').addEventListener('click', () => handleTranslateComposer(false));
    document.getElementById('cw-btn-translate-send').addEventListener('click', () => handleTranslateComposer(true));
  }
  bar.style.display = 'flex';
  updateComposerBarLabel();
}

function isIncomingMessage(el) {
  const row = el.closest('[data-message-id], li[id^="message"], li, .message-wrap, [class*="message-row"]');
  if (row) {
    const cls = (row.className || '') + ' ' + (el.className || '');
    if (/is-outgoing|justify-end|items-end|ml-auto|\bright\b/i.test(cls)) return false;
    if (/is-incoming|justify-start|items-start|mr-auto|\bleft\b/i.test(cls)) return true;
  }
  return el.getBoundingClientRect().left < (window.innerWidth * 0.58);
}

function findMessageTextNodes() {
  const found = [];
  const items = document.querySelectorAll('[data-message-id], li[id^="message"], .message-text__wrap, .message-text--wrap');
  for (const item of items) {
    if (item.closest('.reply-box, .ProseMirror, aside')) continue;
    const textEl = item.matches('.message-text__wrap, .message-text--wrap')
      ? (item.querySelector('.text-content, .prose') || item)
      : item.querySelector('.text-content, .prose, [class*="message-text"], .break-words, p');
    if (textEl && !textEl.closest('.cw-tr-box')) found.push(textEl);
  }
  if (found.length > 0) return Array.from(new Set(found));
  return Array.from(document.querySelectorAll('.prose')).filter((el) => !el.closest('.reply-box, .ProseMirror, aside, .cw-tr-box'));
}

async function translateMessageElement(el, force = false) {
  if (el.dataset.cwTranslating === '1' || (!force && el.dataset.cwTranslated === '1')) return;
  const rawText = (el.innerText || el.textContent || '').trim();
  if (!rawText) return;
  el.dataset.cwTranslating = '1';
  try {
    const incoming = isIncomingMessage(el);
    const targetLang = incoming ? (config.agentLang || 'zh-CN') : getTargetCustomerLang();
    const res = await ipcRenderer.invoke('translate-text', { text: rawText, sourceLang: 'auto', targetLang });
    if (res && res.error) { updateComposerBarLabel(`⚠️ ${res.error}`); return; }
    if (res && res.translatedText) {
      if (incoming && res.detectedLang && res.detectedLang !== 'auto') {
        lastDetectedCustomerLang = res.detectedLang; updateComposerBarLabel();
      }
      if (res.translatedText.toLowerCase() !== rawText.toLowerCase() || force) {
        let box = el.parentElement.querySelector('.cw-tr-box');
        if (!box) { box = document.createElement('div'); box.className = 'cw-tr-box'; el.insertAdjacentElement('afterend', box); }
        box.innerHTML = `<span class="cw-tr-badge">${(res.detectedLang || 'auto').toUpperCase()}→${targetLang.toUpperCase()}</span><span class="cw-tr-text"></span>`;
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
  for (const el of findMessageTextNodes()) {
    if (!el.dataset.cwHasBtn) {
      el.dataset.cwHasBtn = '1';
      const btn = document.createElement('button');
      btn.className = 'cw-tr-manual-btn'; btn.type = 'button'; btn.textContent = '🌐 译';
      btn.addEventListener('click', (ev) => { ev.stopPropagation(); translateMessageElement(el, true); });
      el.insertAdjacentElement('afterend', btn);
    }
    if (!el.dataset.cwTranslated) {
      const incoming = isIncomingMessage(el);
      const text = (el.innerText || '').trim();
      if (incoming && config.autoTranslateIncoming) translateMessageElement(el, false);
      else el.dataset.cwTranslated = '1';
      if (!isInitialLoad && incoming && text && !document.hasFocus() && !recentNotifiedTexts.has(text)) {
        recentNotifiedTexts.add(text);
        if (recentNotifiedTexts.size > 100) recentNotifiedTexts.clear();
        ipcRenderer.send('show-notification', { title: 'Chatwoot 新客户消息', body: text, shouldTranslate: true });
      }
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 't' || e.key === 'T')) { e.preventDefault(); handleTranslateComposer(false); }
  else if (e.ctrlKey && e.shiftKey && e.key === 'Enter') { e.preventDefault(); handleTranslateComposer(true); }
});

window.addEventListener('DOMContentLoaded', async () => {
  await initConfig();
  injectNotificationHook();
  injectStyles();
  let timer = null;
  new MutationObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(scanMessages, 300);
  }).observe(document.body, { childList: true, subtree: true });
  setTimeout(() => { scanMessages(); isInitialLoad = false; }, 2000);
});
