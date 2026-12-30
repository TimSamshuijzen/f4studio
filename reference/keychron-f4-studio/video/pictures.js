// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// pictures.js - draws the parts of the edit that are not the page: the frame of the window, the pointers, the captions and
// the title (art/). It also makes screen.png: the page on the monitor behind the F4. The font is Segoe UI, of Windows.
const { serve, chrome } = require('./chrome.js'), fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '../../../src'), { CHAT } = require('./script.js');
const PAGE = fs.readFileSync(`${SRC}/index.html`, 'utf8'), LOGO = /<svg class="logo"[\s\S]*?<\/svg>/.exec(PAGE)[0], LINE = /<\/h1>\s*<p>(.+?)<\/p>/.exec(PAGE)[1];  // the logo and the line in the header
const says = [...fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8').matchAll(/a\.say\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
const bold = (t) => t.replace(/(Run on F4|VIBE|in C|copy|Studio firmware|Keychron’s (?:own )?firmware|Your idea)/, '<b>$1</b>');
(async () => {
  fs.mkdirSync('art', { recursive: true }); const server = await serve(SRC); const c = await chrome({ args: ['--disable-gpu', '--force-color-profile=srgb'] });
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 2.5, mobile: false });
  await c.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await c.until("typeof $ === 'function' && $('status').textContent === 'Running'"); await c.sleep(500);
  fs.writeFileSync('screen.png', Buffer.from((await c.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await c.send('Page.navigate', { url: 'about:blank' }); await c.sleep(300);
  const shot = async (name, html, w, h, dpr) => {
    await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
    await c.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    await c.eval(`document.documentElement.innerHTML = ${JSON.stringify(`<head><style>*{box-sizing:border-box;margin:0}body{font-family:"Segoe UI";color:#fff;width:${w}px;height:${h}px;overflow:hidden;-webkit-font-smoothing:antialiased}</style></head><body>${html}</body>`)}`);
    await c.sleep(120); const { data } = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`art/${name}.png`, Buffer.from(data, 'base64'));
  };
  const bar = (name, width, title) => shot(name, `<div style="height:44px;background:linear-gradient(#3b4145,#33393d);display:flex;align-items:center;border-bottom:1px solid #1c1f21;position:relative">
    <div style="display:flex;gap:9px;margin-left:18px">${['#6b7378', '#6b7378', '#6b7378'].map((x) => `<i style="width:11px;height:11px;border-radius:50%;background:${x}"></i>`).join('')}</div>
    <div style="position:absolute;left:50%;top:8px;transform:translateX(-50%);width:${Math.round(width * .3)}px;height:28px;border-radius:14px;background:#23272a;display:flex;align-items:center;justify-content:center;gap:8px;font-size:14px;color:#dfddd8">
    ${title}</div></div>`, width, 44, 2.5);
  await bar('bar', 1536, '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#9aa1a5" stroke-width="1.4"><rect x="2" y="5.2" width="8" height="5.6" rx="1.2"/><path d="M3.8 5V3.6a2.2 2.2 0 0 1 4.4 0V5"/></svg>f4stud.io');
  await bar('bar-chat', CHAT.width, 'AI chat');
  const svg = (b) => `<svg width="48" height="48" viewBox="-8 -8 32 32" style="filter:drop-shadow(0 1px 1.2px #0008)">${b}</svg>`;
  await shot('arrow', svg('<path d="M0 0v15.6l3.7-3.5 2.5 5.8 2.7-1.2-2.5-5.6h5.1z" fill="#fff" stroke="#111" stroke-width="1.1" stroke-linejoin="round"/>'), 48, 48, 10);
  const hand = (s, f) => `<g fill="${f}" stroke="${s}" stroke-linejoin="round" stroke-linecap="round">`;
  const H = 'M-1.3 .9a1.35 1.35 0 0 1 2.7 0V7l.35-.05A1.3 1.3 0 0 1 4.2 7.6l.4-.1a1.3 1.3 0 0 1 2.3.75l.35-.05a1.25 1.25 0 0 1 2 1.05v3.1c0 1.5-.45 2.4-.95 3.35-.3.55-.4 1-.4 1.6H.6c-.1-1-.6-1.7-1.3-2.5-.9-1-1.8-2.4-2.7-3.9-.5-.85-.95-1.4-.6-2 .4-.7 1.35-.65 1.9 0l.8.95z';
  await shot('hand', svg(`${hand('#111', '#fff')}<path d="${H}" stroke-width="1.15"/><path d="M1.75 7.2v2.4M4.5 7.8v1.9M7.1 8.5v1.4" stroke-width=".8" fill="none"/></g>`), 48, 48, 10);
  await shot('beam', svg('<g transform="scale(.84)" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M-2.6-7.4C-1.2-7.4 0-7 0-5.8V5.8C0 7-1.2 7.4-2.6 7.4M2.6-7.4C1.2-7.4 0-7 0-5.8M0 5.8C0 7 1.2 7.4 2.6 7.4" stroke="#111" stroke-width="2.6"/><path d="M-2.6-7.4C-1.2-7.4 0-7 0-5.8V5.8C0 7-1.2 7.4-2.6 7.4M2.6-7.4C1.2-7.4 0-7 0-5.8M0 5.8C0 7 1.2 7.4 2.6 7.4" stroke="#fff" stroke-width="1.15"/></g>'), 48, 48, 10);
  for (const [k, text] of says.entries()) await shot('say' + k, `<div style="height:96px;display:flex;align-items:center;justify-content:center"><span style="padding:12px 30px 14px;border-radius:18px;background:#131618d9;border:1px solid #ffffff1c;box-shadow:0 6px 18px #0005;font-size:34px;line-height:1.2;letter-spacing:.002em;color:#eceae5;white-space:pre">${bold(text).replace(/<b>/g, '<b style="font-weight:600;color:#fff">')}</span></div>`, 1500, 96, 1);
  // the three steps beside the F4, while it starts for new firmware
  const STEPS = [['Unplug the F4', ''], ['Push the small button', 'in this hole, with a wooden toothpick.'], ['Hold it, and plug in', 'The lights stay off: that is normal.']];
  for (const [k, [what, more]] of STEPS.entries()) await shot('step' + k, `<div style="display:grid;grid-template-columns:62px 1fr;column-gap:24px;padding:14px 10px 10px 14px;text-shadow:0 2px 5px #0009,0 0 26px #000a"><i style="width:60px;height:60px;border-radius:50%;border:3px solid #ffd257;font:600 32px/52px 'Segoe UI';text-align:center;color:#ffd257;box-shadow:0 2px 10px #0006">${k + 1}</i>
    <div style="font-size:44px;font-weight:600;line-height:58px;letter-spacing:-.005em">${what}<p style="font-size:28px;font-weight:400;line-height:1.36;color:#f1ece4;letter-spacing:0;margin-top:4px">${more}</p></div></div>`, 600, 220, 1);
  for (const [name, light] of [['chip', '#43d17a;box-shadow:0 0 8px #43d17a'], ['chip-off', '#7b8488']]) await shot(name, `<div style="display:inline-flex;align-items:center;gap:10px;height:38px;padding:0 16px 1px 14px;border-radius:19px;background:#0f1112b8;font-size:19px;font-weight:600;color:#f3f1ed"><i style="width:10px;height:10px;border-radius:50%;background:${light}"></i>Your F4</div>`, 150, 40, 1);
  const cap = (text, width) => `<span style="display:flex;align-items:center;justify-content:center;width:${width}px;height:46px;border-radius:9px;background:#3a4146;box-shadow:inset 0 1px 0 #ffffff2e,0 3px 0 #15181a;padding-bottom:2px">${text}</span>`;
  await shot('keys', `<div style="display:flex;align-items:center;justify-content:center;gap:10px;margin:20px;width:190px;height:78px;border-radius:17px;background:#16191bdd;box-shadow:0 8px 18px #0005;font-size:23px;font-weight:600;color:#f3f1ed">${cap('Ctrl', 74)}<span style="color:#aab0b3">+</span>${cap('V', 48)}</div>`, 230, 118, 1);
  const shade = 'text-shadow:0 2px 5px #0007,0 0 34px #0009';
  await shot('title1', `<div style="display:flex;align-items:center;gap:22px;padding:14px 20px 44px;font-size:92px;letter-spacing:-.015em;line-height:1;${shade}">${LOGO.replace('<svg ', '<svg width="100" height="100" style="filter:drop-shadow(0 6px 14px #0009)" ')}<span><b style="font-weight:700">F4</b> Studio</span></div>`, 640, 160, 1);
  await shot('title2', `<div style="padding:6px 22px;width:600px;text-wrap:balance;font-size:31px;line-height:1.36;color:#f1ece4;${shade}">${LINE}</div>`, 640, 110, 1);
  await shot('title3', `<div style="padding:8px 22px;font-size:40px;font-weight:600;letter-spacing:.005em;${shade}">f4stud.io</div>`, 640, 76, 1);
  await shot('title4', `<div style="padding:8px 22px;font-size:22px;line-height:1.36;color:#ddd7ce;${shade}">F4 Studio is not affiliated with Keychron</div>`, 640, 50, 1);
  fs.writeFileSync('art/says.json', JSON.stringify(says)); await c.close(); process.exit(0);
})();
