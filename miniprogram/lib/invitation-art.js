// const { request } = require('./transport');
const { defaultEventCover } = require('./events');
const pearl = '/assets/storefront/pearl-editorial.jpg';

function loadImage(canvas, src) {
  return new Promise((resolve, reject) => {
    const image = canvas.createImage();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片加载失败，请重试。'));
    image.src = src;
  });
}

// All three formats use one 375-unit drawing grid. WeChat chat thumbnails are 5:4.
async function renderLetter(page, item, format) {
  const card = format === 'card';
  const poster = format === 'poster';
  const height = card ? 300 : poster ? 460 : 350;
  const canvas = await new Promise(resolve => page.createSelectorQuery().select('#letter')
    .node(result => resolve(result?.node)).exec());
  if (!canvas) throw new Error('邀请函画布暂不可用。');
  canvas.width = 1125;
  canvas.height = height * 3;
  const ctx = canvas.getContext('2d');
  ctx.scale(3, 3);
  const paper = '#fbf8f2';
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 375, height);
  const usesEventCover = format === 'letter' || poster;
  const cover = usesEventCover ? (item.cover || defaultEventCover) : pearl;
  const photo = await loadImage(canvas, cover).catch(error => {
    if (!usesEventCover || cover === defaultEventCover) throw error;
    return loadImage(canvas, defaultEventCover);
  });
  const w = card ? 282 : 248;
  const h = w * photo.height / photo.width;
  const edge = card ? 300 : 206;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 375, edge);
  ctx.clip();
  ctx.drawImage(photo, 375-w, (edge-h)*0.74, w, h);
  for (const gradient of [ctx.createLinearGradient(card ? 96 : 130, 0, 222, 0),
    ctx.createLinearGradient(0, edge, 0, edge-28)]) {
    gradient.addColorStop(0, paper);
    gradient.addColorStop(1, 'rgba(251,248,242,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 375, edge);
  }
  ctx.restore();
  function line(value, y, size, max, x = 22, color = '#33291f', face = 'serif') {
    ctx.fillStyle = color;
    ctx.textAlign = x === 187.5 ? 'center' : 'left';
    const chars = Array.from(value || '');
    ctx.font = size + 'px ' + face;
    while (size > 12 && ctx.measureText(chars.join('')).width > max) {
      ctx.font = --size + 'px ' + face;
    }
    if (ctx.measureText(chars.join('')).width > max) {
      while (chars.length && ctx.measureText(chars.join('') + '…').width > max) chars.pop();
      chars.push('…');
    }
    ctx.fillText(chars.join(''), x, y);
  }
  line('T A S A K I', card ? 72 : 46, 21, 150);
  line('P R I V A T E   V I E W I N G', card ? 131 : 93, 10, 160, 22, '#795c36');
  line(Array.from(item.headline).join(' '), card ? 176 : 132, card ? 33 : 29, 183);
  line(item.subtitle, card ? 207 : 161, card ? 15 : 13, 174, 22, '#33291f', 'sans-serif');
  if (!card) {
    line((item.host || '诚') + '邀您一同赴约', 243, 17, 330, 187.5);
    line(item.dateLine, 278, 20, 330, 187.5);
    line(item.store, 308, 15, 330, 187.5, '#33291f', 'sans-serif');
    ctx.fillStyle = '#dfd6c7';
    ctx.fillRect(22, 348, 331, 1);
  }
  if (poster) {
    // 暂用固定的邀请二维码，恢复按邀请生成时启用以下请求。
    // const { image } = await request('/api/customer/invitations/' + item.id + '/friend-code/', {
    //   method: 'POST', data: { page: 'pages/friend-invite/index' },
    // });
    // if (!image) throw new Error('暂时无法生成邀请小程序码，请重试或分享微信邀请卡片。');
    // const code = await loadImage(canvas, image);
    const code = await loadImage(canvas, '/assets/v2/invitation-qr.png');
    const codeHeight = 86 * code.height / code.width;
    ctx.drawImage(code, 30, 361 + (86 - codeHeight) / 2, 86, codeHeight);
    line('扫码查看邀请函', 398, 14, 215, 132);
    line('敬请于 ' + item.deadline.replace(/^\d+ 年 /, '') + ' 前回复', 422, 13, 225, 132);
  }
  return new Promise((resolve, reject) => wx.canvasToTempFilePath({
    canvas, fileType: 'png', destWidth: canvas.width, destHeight: canvas.height,
    success: result => resolve(result.tempFilePath),
    fail: () => reject(new Error('无法生成邀请函，请重试。')),
  }, page));
}

module.exports = { renderLetter, pearl };
