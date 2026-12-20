function isQrMatrix(matrix) {
  return Array.isArray(matrix) && matrix.length >= 21 && matrix.length <= 185
    && matrix.every((row) =>
      Array.isArray(row) && row.length === matrix.length && row.every((cell) => typeof cell === 'boolean'));
}

function drawQrCode(result, matrix) {
  if (!result?.node) throw new Error('Canvas unavailable');
  const windowInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  const width = Math.floor(Math.min(result.width, result.height) * windowInfo.pixelRatio);
  const moduleSize = Math.floor(width / (matrix.length + 8));
  if (moduleSize < 1) throw new Error('Canvas too small');

  const origin = Math.floor((width - moduleSize * matrix.length) / 2);
  const canvas = result.node;
  canvas.width = width;
  canvas.height = width;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, width);
  context.fillStyle = '#141b24';
  matrix.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) context.fillRect(origin + x * moduleSize, origin + y * moduleSize, moduleSize, moduleSize);
    });
  });
}

module.exports = { drawQrCode, isQrMatrix };
