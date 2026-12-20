const prefix = 'tasaki:consumer-preview:';

function read(key, fallback) {
  try {
    const value = wx.getStorageSync(prefix + key);
    return value === '' || value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  wx.setStorageSync(prefix + key, value);
  return value;
}

const previewAccountKey = 'preview-account';

function previewKey(key, account = read(previewAccountKey, '')) {
  return account ? 'account:' + account + ':' + key : key;
}

function readPreview(key, fallback, account) {
  return read(previewKey(key, account), fallback);
}

function writePreview(key, value, account) {
  return write(previewKey(key, account), value);
}

function setPreviewAccount(account) { write(previewAccountKey, account); }

// Remove every local preview record after an account is deactivated.
function clearPreviewData() {
  try {
    const { keys } = wx.getStorageInfoSync();
    for (const key of keys || []) {
      if (key.startsWith(prefix)) wx.removeStorageSync(key);
    }
  } catch {
    // Storage may be unavailable; the signed-out flag still applies below.
  }
}

module.exports = { clearPreviewData, read, write, readPreview, writePreview, setPreviewAccount };
