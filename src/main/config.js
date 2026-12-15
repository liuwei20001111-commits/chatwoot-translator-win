const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_CONFIG = {
  chatwootUrl: 'https://app.chatwoot.com',
  autoTranslateIncoming: true,
  agentLang: 'zh-CN',
  customerLang: 'auto',
  provider: 'google',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  deeplApiKey: '',
  enableNotifications: true,
  translateNotifications: true,
  notificationSound: true,
  minimizeToTray: true
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  const filePath = getConfigPath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    }
  } catch (err) {
    console.error('Failed to load config:', err);
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfig(newConfig) {
  const merged = { ...loadConfig(), ...newConfig };
  const filePath = getConfigPath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(merged, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save config:', err);
  }
  return merged;
}

module.exports = {
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig
};
