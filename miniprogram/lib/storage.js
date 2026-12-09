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

module.exports = { read, write };
