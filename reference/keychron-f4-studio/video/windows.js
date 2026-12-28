// SPDX-License-Identifier: GPL-3.0-only
// Copyright (C) 2026 Tim Samshuijzen
//
// windows.js - runs in the page, after usb.js of the page tests and inpage.js. A Chrome without a window does not show its own
// windows: the list to choose a device, and the one to save a file. Here they are drawn in the page. They look like no real product.
{
  const style = `
    dialog.film { position: fixed; margin: 0; padding: 0; border: 1px solid #596166; border-radius: 13px; background: #24282b; color: #eceae5; font: 14px/1.4 "Segoe UI", sans-serif; box-shadow: 0 18px 50px #000c; cursor: default; }
    dialog.film * { cursor: default; }
    dialog.film::backdrop { background: none; }
    dialog.film p { margin: 0; }
    dialog.film svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linejoin: round; }
    dialog.film .row { display: flex; align-items: center; gap: 11px; padding: 0 12px; border-radius: 7px; }
    dialog.film .row:hover { background: #343a3e; }
    dialog.film .row.on { background: #2c4a78; }
    dialog.film footer { display: flex; justify-content: flex-end; gap: 9px; }
    dialog.film footer span { width: 96px; height: 33px; border-radius: 17px; border: 1px solid #596166; text-align: center; font-weight: 600; line-height: 30px; transition: background .12s; }
    dialog.film footer .yes { border-color: transparent; background: #4a5055; color: #8f979b; }
    dialog.film.ready footer .yes { background: #9cc3ff; color: #10233f; }
    dialog.film.ready footer .yes:hover { background: #b9d4ff; }
    #film-list { left: 538px; top: 9px; width: 372px; padding: 17px 18px 16px; }
    #film-list b { font-size: 15.5px; font-weight: 600; }
    #film-list .list { height: 124px; margin: 13px 0 15px; padding: 5px; border-radius: 9px; background: #181b1d; }
    #film-list .row { height: 36px; }
    #film-save { left: 448px; top: 214px; width: 640px; }
    #film-save h3 { margin: 0; padding: 13px 18px 12px; font-size: 14.5px; font-weight: 600; }
    #film-save .files { display: grid; grid-template-columns: 158px 1fr; height: 168px; border: solid #3d4448; border-width: 1px 0; background: #1b1e20; }
    #film-save .places { padding: 8px; border-right: 1px solid #3d4448; }
    #film-save .places .row { height: 32px; }
    #film-save .places .on { background: #3a4146; }
    #film-save .empty { display: grid; place-items: center; color: #868f94; }
    #film-save label { display: grid; grid-template-columns: 84px 1fr; align-items: center; margin: 14px 18px 0; color: #b5bbbe; }
    #film-save label span { height: 32px; padding: 0 10px; border: 1px solid #596166; border-radius: 6px; background: #181b1d; color: #fff; line-height: 29px; }
    #film-save label mark { padding: 2px 0; background: #2f62b5; color: #fff; }
    #film-save footer { padding: 15px 18px 17px; }`;
  const folder = '<svg viewBox="0 0 18 18"><path d="M2 4.5h5l1.6 2H16v8H2z"/></svg>', device = '<svg viewBox="0 0 18 18"><rect x="3.5" y="4.5" width="11" height="11" rx="2"/><path d="M9 4.5V1.5"/></svg>';
  let sheet;
  // Shows one of the windows. The answer: true after its blue button, false after Cancel.
  const show = (id, html, ready = false) => new Promise((answer) => {
    sheet ??= document.head.appendChild(Object.assign(document.createElement('style'), { textContent: style }));
    const box = Object.assign(document.createElement('dialog'), { id, className: `film${ready ? ' ready' : ''}`, innerHTML: html });
    box.onclick = ({ target }) => {
      if (target.closest('.list .row')) { target.closest('.row').classList.add('on'); box.classList.add('ready'); }
      const end = target.closest('footer span');
      if (!end || (end.className === 'yes' && !box.classList.contains('ready'))) return;
      box.close(); box.remove(); answer(end.className === 'yes');
    };
    document.body.append(box); box.showModal(); document.activeElement.blur();
  });
  const list = async (name) => { if (!await show('film-list', `<b>f4stud.io wants to connect</b><div class="list"><div class="row">${device}${name}</div></div><footer><span class="yes">Connect</span><span>Cancel</span></footer>`)) throw new DOMException('Nothing was chosen.', 'NotFoundError'); };

  navigator.usb.requestDevice = async () => { await list(usb.device.productName); return usb.device; };
  navigator.hid.requestDevice = async () => { await list(f4real.device.productName); return [f4real.device]; };
  let saved;
  window.showSaveFilePicker = async ({ suggestedName: name }) => {
    const ok = await show('film-save', `<h3>Save a copy of your F4</h3><div class="files"><div class="places"><div class="row">${folder}Desktop</div><div class="row on">${folder}Documents</div><div class="row">${folder}Downloads</div></div><div class="empty">This folder is empty.</div></div>
      <label>File name<span><mark>${name}</mark></span></label><footer><span class="yes">Save</span><span>Cancel</span></footer>`, true);
    if (!ok) throw new DOMException('The user aborted a request.', 'AbortError');
    return { name, createWritable: async () => ({ write: async (bytes) => { saved = bytes.slice(); }, close: async () => {} }), getFile: async () => ({ arrayBuffer: async () => saved.buffer }) };
  };
}
