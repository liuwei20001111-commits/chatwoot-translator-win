const { net } = require('electron');

const MAX_CACHE = 1000;
const cache = new Map();

const LANG_NAMES = {
  'auto': 'Auto Detect', 'zh-CN': 'Simplified Chinese', 'zh-TW': 'Traditional Chinese',
  'en': 'English', 'ja': 'Japanese', 'ko': 'Korean', 'es': 'Spanish', 'fr': 'French',
  'de': 'German', 'ru': 'Russian', 'pt': 'Portuguese', 'ar': 'Arabic', 'vi': 'Vietnamese',
  'th': 'Thai', 'id': 'Indonesian', 'it': 'Italian'
};

function doFetch(url, options) {
  return net && net.fetch ? net.fetch(url, options) : fetch(url, options);
}
function getCache(key) {
  if (!cache.has(key)) return null;
  const val = cache.get(key); cache.delete(key); cache.set(key, val); return val;
}
function setCache(key, val) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, val);
}
function normalizeLang(code) {
  if (!code) return 'auto';
  const lower = String(code).toLowerCase();
  if (lower === 'zh' || lower === 'zh-cn' || lower === 'zh-hans') return 'zh-CN';
  if (lower === 'zh-tw' || lower === 'zh-hant') return 'zh-TW';
  return lower.split('-')[0];
}
async function translateGoogle(text, sourceLang, targetLang) {
  const sl = sourceLang && sourceLang !== 'auto' ? sourceLang : 'auto';
  const tl = targetLang || 'zh-CN';
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await doFetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
  const data = await res.json();
  const translatedText = Array.isArray(data?.[0]) ? data[0].map((p) => (p && p[0] ? p[0] : '')).join('') : text;
  return { translatedText: translatedText.trim(), detectedLang: normalizeLang(data?.[2] || sl) };
}
async function translateOpenAI(text, sourceLang, targetLang, config) {
  if (!config.openaiApiKey) throw new Error('请先在设置中填写 OpenAI API Key');
  const baseUrl = (config.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const targetName = LANG_NAMES[targetLang] || targetLang;
  const sourceHint = sourceLang && sourceLang !== 'auto' ? `from ${LANG_NAMES[sourceLang] || sourceLang} ` : '';
  const res = await doFetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${config.openaiApiKey}` },
    body: JSON.stringify({
      model: config.openaiModel || 'gpt-4o-mini', temperature: 0.2,
      messages: [
        { role: 'system', content: `You are a professional customer support translator. Translate the user's message ${sourceHint}into ${targetName}. Preserve tone, formatting, URLs, and placeholders. Output ONLY the translated text.` },
        { role: 'user', content: text }
      ]
    })
  });
  if (!res.ok) { const t = await res.text(); throw new Error(`OpenAI HTTP ${res.status}: ${t.slice(0, 120)}`); }
  const data = await res.json();
  return { translatedText: data?.choices?.[0]?.message?.content?.trim() || text, detectedLang: sourceLang === 'auto' ? 'auto' : normalizeLang(sourceLang) };
}
function toDeepLLang(code, isTarget) {
  const map = { 'zh-CN': 'ZH-HANS', 'zh-TW': 'ZH-HANT', 'en': isTarget ? 'EN-US' : 'EN', 'pt': isTarget ? 'PT-PT' : 'PT' };
  return map[code] || code.toUpperCase();
}
async function translateDeepL(text, sourceLang, targetLang, config) {
  if (!config.deeplApiKey) throw new Error('请先在设置中填写 DeepL API Key');
  const endpoint = config.deeplApiKey.endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate';
  const body = { text: [text], target_lang: toDeepLLang(targetLang, true) };
  if (sourceLang && sourceLang !== 'auto') body.source_lang = toDeepLLang(sourceLang, false);
  const res = await doFetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `DeepL-Auth-Key ${config.deeplApiKey}` },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`DeepL HTTP ${res.status}`);
  const data = await res.json();
  const first = data?.translations?.[0];
  return { translatedText: (first?.text || text).trim(), detectedLang: normalizeLang(first?.detected_source_language || sourceLang) };
}
async function translateText({ text, sourceLang = 'auto', targetLang = 'zh-CN', config }) {
  const clean = (text || '').trim();
  if (!clean) return { translatedText: '', detectedLang: 'auto' };
  const provider = config?.provider || 'google';
  const cacheKey = `${provider}:${sourceLang}:${targetLang}:${clean}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;
  let result;
  if (provider === 'openai') result = await translateOpenAI(clean, sourceLang, targetLang, config);
  else if (provider === 'deepl') result = await translateDeepL(clean, sourceLang, targetLang, config);
  else result = await translateGoogle(clean, sourceLang, targetLang);
  setCache(cacheKey, result);
  return result;
}
module.exports = { translateText, normalizeLang };
