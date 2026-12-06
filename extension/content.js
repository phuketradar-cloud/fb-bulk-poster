(() => {
  if (window.__fbBulkPoster) return;
  window.__fbBulkPoster = true;

  const IMG_RE = /\.(jpe?g|png|webp|gif)$/i;
  const LABELS = ["แสดงความคิดเห็น", "เขียนความคิดเห็น", "Write a comment", "Write a public comment", "Comment as"];
  const SUBMIT_LABELS = ["โพสต์ความคิดเห็น", "ส่งความคิดเห็น", "แสดงความคิดเห็น", "Comment", "Post comment", "Press Enter to post"];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const natural = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

  let files = [];
  let folderName = "";
  let running = false;
  let stopFlag = false;

  // ---------- UI (shadow DOM กัน CSS ชนกับ Facebook) ----------
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:64px;right:16px;z-index:2147483647;display:none";
  const root = host.attachShadow({ mode: "open" });
  const ICON = {
    logo: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/></svg>',
    folder: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    photo: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    min: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>',
    trash: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>'
  };
  root.innerHTML = `
  <style>
    :host{all:initial}
    *{box-sizing:border-box}
    .app{--bg:#F4F6FA;--surface:#fff;--primary:#2563EB;--primary-h:#1D4ED8;--soft:#F1F5F9;--text:#172033;--muted:#64748B;--border:#E2E8F0;--ok:#16A34A;--warn:#F59E0B;--danger:#DC2626;
      width:min(420px,calc(100vw - 24px));max-height:calc(100vh - 84px);display:flex;flex-direction:column;
      font:14px/1.5 Inter,"Noto Sans Thai","Leelawadee UI","Segoe UI",system-ui,sans-serif;color:var(--text);background:var(--bg);
      border:1px solid var(--border);border-radius:16px;box-shadow:0 20px 50px rgba(15,23,42,.22),0 2px 6px rgba(15,23,42,.08);overflow:hidden;
      animation:pop .18s ease-out}
    @keyframes pop{from{opacity:0;transform:translateY(-6px) scale(.98)}to{opacity:1;transform:none}}
    header{display:flex;align-items:center;gap:10px;padding:12px 14px;background:var(--surface);border-bottom:1px solid var(--border)}
    .logo{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#3B82F6,#2563EB);color:#fff;display:grid;place-items:center;flex:none}
    .ttl{flex:1;min-width:0}
    .ttl b{display:block;font-size:13.5px;letter-spacing:.04em;font-weight:700}
    .ttl span{display:block;font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ver{font-size:11px;font-weight:600;color:var(--primary);background:#DBEAFE;border-radius:999px;padding:2px 8px}
    .ib{width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:var(--muted);display:grid;place-items:center;cursor:pointer;transition:.15s}
    .ib:hover{background:var(--soft);color:var(--text)}
    .body{padding:12px;overflow:auto;display:flex;flex-direction:column;gap:12px}
    .body::-webkit-scrollbar,#log::-webkit-scrollbar{width:8px}
    .body::-webkit-scrollbar-thumb,#log::-webkit-scrollbar-thumb{background:#CBD5E1;border-radius:8px}
    .card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px;transition:box-shadow .15s,border-color .15s}
    .card:hover{box-shadow:0 4px 14px rgba(15,23,42,.06);border-color:#CBD5E1}
    .card h4{margin:0 0 10px;font-size:11.5px;letter-spacing:.08em;color:var(--muted);font-weight:700;display:flex;justify-content:space-between;align-items:center}
    .grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .btn{display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--border);background:var(--soft);color:var(--text);
      border-radius:10px;padding:11px 12px;font:600 13.5px inherit;font-family:inherit;cursor:pointer;transition:.15s}
    .btn:hover:not(:disabled){background:#E8EEF6;border-color:#CBD5E1;transform:translateY(-1px)}
    .btn:disabled{opacity:.5;cursor:not-allowed}
    .btn.primary{background:var(--primary);border-color:var(--primary);color:#fff;padding:13px;font-size:14.5px}
    .btn.primary:hover:not(:disabled){background:var(--primary-h);border-color:var(--primary-h)}
    .btn.danger{background:#fff;border-color:var(--danger);color:var(--danger);padding:13px}
    .btn.danger:hover:not(:disabled){background:var(--danger);color:#fff}
    .info{margin-top:10px;background:#EFF6FF;border:1px solid #BFDBFE;border-radius:10px;padding:10px 12px;display:flex;align-items:center;gap:10px}
    .info.empty{background:var(--soft);border-color:var(--border);color:var(--muted)}
    .info .n{font-size:20px;font-weight:700;color:var(--primary);line-height:1.1}
    .info.empty .n{color:var(--muted);font-size:14px;font-weight:500}
    .info small{display:block;color:var(--muted);font-size:12px;max-width:230px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .link{margin-left:auto;border:0;background:none;color:var(--primary);font:600 12px inherit;font-family:inherit;cursor:pointer;padding:4px 6px;border-radius:6px}
    .link:hover{background:#DBEAFE}
    .row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 0}
    .row+.row{border-top:1px dashed var(--border)}
    .row label{font-size:13px}
    .row small{display:block;color:var(--muted);font-size:11.5px}
    .num{width:72px;padding:7px 8px;border:1px solid var(--border);border-radius:8px;font:600 13.5px inherit;font-family:inherit;text-align:center;color:var(--text);background:#fff;transition:.15s}
    .num:focus{outline:none;border-color:var(--primary);box-shadow:0 0 0 3px rgba(37,99,235,.18)}
    .num:disabled{background:var(--soft);color:var(--muted)}
    .pair{display:flex;align-items:center;gap:6px;color:var(--muted)}
    .chk{display:flex;align-items:center;gap:10px;cursor:pointer;font-size:13px}
    .chk input{width:17px;height:17px;accent-color:var(--primary)}
    .actions{display:grid;grid-template-columns:1.6fr 1fr;gap:8px}
    .status{display:none;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.06em;margin-bottom:10px;color:var(--ok)}
    .status.on{display:flex}
    .dot{width:9px;height:9px;border-radius:50%;background:var(--ok);animation:pulse 1.2s infinite}
    @keyframes pulse{0%{box-shadow:0 0 0 0 rgba(22,163,74,.5)}100%{box-shadow:0 0 0 9px rgba(22,163,74,0)}}
    #prog{display:none}#prog.on{display:block}
    .pn{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px}
    .pn b{font-size:17px}.pn span{color:var(--primary);font-weight:700}
    .bar{height:10px;background:var(--soft);border-radius:999px;overflow:hidden;border:1px solid var(--border)}
    .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#3B82F6,#2563EB);border-radius:999px;transition:width .4s ease}
    .task{margin-top:8px;color:var(--muted);font-size:12.5px}
    .tools{display:flex;gap:4px}
    .tb{display:flex;align-items:center;gap:4px;border:0;background:var(--soft);color:var(--muted);border-radius:7px;padding:4px 8px;font:600 11.5px inherit;font-family:inherit;cursor:pointer;letter-spacing:0;transition:.15s}
    .tb:hover{background:#E2E8F0;color:var(--text)}
    #log{height:190px;overflow:auto;background:#0F172A;border-radius:10px;padding:8px 10px;font:12px/1.65 "Cascadia Mono",Consolas,"Courier New",monospace}
    .ln{display:flex;gap:8px;align-items:flex-start;word-break:break-word}
    .ln time{color:#64748B;flex:none}
    .ln .ic{flex:none;width:14px;text-align:center;font-weight:700}
    .ln.l-info{color:#CBD5E1}.ln.l-info .ic{color:#60A5FA}
    .ln.l-ok{color:#BBF7D0}.ln.l-ok .ic{color:#4ADE80}
    .ln.l-warn{color:#FDE68A}.ln.l-warn .ic{color:#FBBF24}
    .ln.l-err{color:#FECACA}.ln.l-err .ic{color:#F87171}
    .note{font-size:11.5px;color:var(--muted);text-align:center}
    .min .body{display:none}
    .toast{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);background:#172033;color:#fff;padding:7px 14px;border-radius:999px;font-size:12.5px;opacity:0;pointer-events:none;transition:.2s}
    .toast.on{opacity:1}
    .wrap{position:relative;display:flex;flex-direction:column;min-height:0}
    @media (max-width:480px){.grid2,.actions{grid-template-columns:1fr}.row{flex-wrap:wrap}.info small{max-width:150px}#log{height:150px}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
  </style>
  <div class="app" id="app"><div class="wrap">
    <header>
      <div class="logo">${ICON.logo}</div>
      <div class="ttl"><b>FB PHOTO ASSISTANT</b><span>Automated Photo Comment Assistant</span></div>
      <span class="ver">V3.0</span>
      <button class="ib" id="minb" title="ย่อ / ขยาย">${ICON.min}</button>
      <button class="ib" id="close" title="ปิด">${ICON.close}</button>
    </header>
    <div class="body">
      <section class="card">
        <h4>PHOTO SOURCE</h4>
        <div class="grid2">
          <button class="btn" id="pickDir">${ICON.folder} เลือกโฟลเดอร์</button>
          <button class="btn" id="pickFiles">${ICON.photo} เลือกรูปภาพ</button>
        </div>
        <div class="info empty" id="sel">
          <div><div class="n" id="selN">ยังไม่ได้เลือกรูป</div><small id="selS">เลือกโฟลเดอร์หรือไฟล์รูปเพื่อเริ่มต้น</small></div>
          <button class="link" id="clearSel" style="display:none">ล้างที่เลือก</button>
        </div>
      </section>

      <section class="card" id="cfg">
        <h4>POSTING CONFIGURATION</h4>
        <div class="row"><label class="chk"><input type="checkbox" id="cap" checked> ใช้ชื่อไฟล์เป็นแคปชั่น<small>เช่น ราคา / ชื่อสินค้า</small></label></div>
        <div class="row"><label class="chk"><input type="checkbox" id="closing" checked> โพสต์รูปปิดท้ายเมื่อลงครบทุกรูป<small>"ครบแล้วจ้า ขอบคุณทุกท่านที่อุดหนุนนะ"</small></label></div>
        <div class="row"><div><label>ช่วงเวลาพักระหว่างรูป</label><small>สุ่มระหว่างค่าต่ำสุดถึงสูงสุด (วินาที)</small></div>
          <div class="pair"><input class="num" type="number" id="dmin" value="2" min="1"> – <input class="num" type="number" id="dmax" value="5" min="1"></div></div>
        <div class="row"><div><label>จำนวนรูปสูงสุดที่จะโพสต์</label><small>0 = ไม่จำกัด</small></div>
          <input class="num" type="number" id="limit" value="0" min="0"></div>
      </section>

      <section class="card">
        <div class="status" id="status"><span class="dot"></span>RUNNING · กำลังโพสต์</div>
        <div class="actions">
          <button class="btn primary" id="start">${ICON.play} เริ่มโพสต์</button>
          <button class="btn danger" id="stop" disabled>${ICON.stop} หยุด</button>
        </div>
        <div style="margin-top:8px;text-align:center"><button class="link" id="resetPosted" style="margin:0">ล้างประวัติ "โพสต์แล้ว" ของหน้านี้</button></div>
        <div class="note" style="margin-top:6px">เปิดหน้าโพสต์และเลื่อนให้เห็นช่องคอมเมนต์ก่อนกดเริ่ม</div>
      </section>

      <section class="card" id="prog">
        <h4>POSTING PROGRESS</h4>
        <div class="pn"><b id="pcount">0 / 0 รูป</b><span id="ppct">0%</span></div>
        <div class="bar"><i id="pbar"></i></div>
        <div class="task" id="ptask">กำลังเตรียม...</div>
      </section>

      <section class="card">
        <h4>ACTIVITY LOG
          <span class="tools"><button class="tb" id="copyLog" title="คัดลอก log">${ICON.copy} คัดลอก</button><button class="tb" id="clearLog" title="ล้าง log">${ICON.trash} ล้าง</button></span>
        </h4>
        <div id="log"></div>
      </section>
    </div>
    <div class="toast" id="toast"></div>
  </div></div>`;
  document.documentElement.appendChild(host);
  const $ = (id) => root.getElementById(id);

  const hhmmss = () => new Date().toLocaleTimeString("th-TH", { hour12: false });
  const MARK = { info: "i", ok: "✓", warn: "!", err: "✕" };
  const logLines = [];
  function log(m, type) {
    if (!type) type = /ล้มเหลว|ผิดพลาด|ไม่สำเร็จ|ไม่พบ|ไม่ขึ้น/.test(m) ? "err" : /สำเร็จ|จบ/.test(m) ? "ok" : /หยุด|ยกเลิก|กรุณา/.test(m) ? "warn" : "info";
    const t = hhmmss();
    logLines.push(`[${t}] ${m.trim()}`);
    const el = document.createElement("div");
    el.className = "ln l-" + type;
    const tm = document.createElement("time"); tm.textContent = t;
    const ic = document.createElement("span"); ic.className = "ic"; ic.textContent = MARK[type];
    const tx = document.createElement("span"); tx.textContent = m.trim();
    el.append(tm, ic, tx);
    const box = $("log");
    box.appendChild(el);
    box.scrollTop = box.scrollHeight;
  }
  function toast(m) {
    const t = $("toast"); t.textContent = m; t.classList.add("on");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("on"), 1800);
  }
  const setTask = (m) => { $("ptask").textContent = m; };

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "toggle-panel") host.style.display = host.style.display === "none" ? "block" : "none";
  });
  $("close").onclick = () => (host.style.display = "none");
  $("minb").onclick = () => $("app").classList.toggle("min");

  function renderSelection() {
    const has = files.length > 0;
    $("sel").classList.toggle("empty", !has);
    $("clearSel").style.display = has ? "" : "none";
    $("selN").textContent = has ? `เลือกแล้ว ${files.length} รูป · พร้อมโพสต์` : "ยังไม่ได้เลือกรูป";
    $("selS").textContent = has ? (folderName ? `โฟลเดอร์: ${folderName}` : "เลือกจากไฟล์รูปภาพ") : "เลือกโฟลเดอร์หรือไฟล์รูปเพื่อเริ่มต้น";
  }
  function pick(dir) {
    if (running) return;
    const inp = document.createElement("input");
    inp.type = "file";
    inp.multiple = true;
    inp.accept = "image/*";
    if (dir) inp.webkitdirectory = true;
    inp.onchange = () => {
      const all = [...inp.files];
      files = all.filter((f) => IMG_RE.test(f.name)).sort(natural);
      folderName = dir && all[0] && all[0].webkitRelativePath ? all[0].webkitRelativePath.split("/")[0] : "";
      renderSelection();
      if (files.length) { log(`เลือก${dir ? "โฟลเดอร์" : "ไฟล์"}สำเร็จ: ${files.length} รูป`, "ok"); toast(`เลือกแล้ว ${files.length} รูป`); }
      else if (all.length) log("ไม่พบไฟล์รูป (jpg/png/webp/gif) ในที่ที่เลือก", "warn");
    };
    inp.click();
  }
  $("pickDir").onclick = () => pick(true);
  $("pickFiles").onclick = () => pick(false);
  $("clearSel").onclick = () => { if (running) return; files = []; folderName = ""; renderSelection(); log("ล้างรูปที่เลือกแล้ว", "info"); };
  $("clearLog").onclick = () => { $("log").textContent = ""; logLines.length = 0; };
  $("copyLog").onclick = async () => {
    try { await navigator.clipboard.writeText(logLines.join("\n")); toast("คัดลอก log แล้ว"); }
    catch { toast("คัดลอกไม่สำเร็จ"); }
  };
  renderSelection();
  log("พร้อมใช้งาน: เลือกรูป ตั้งค่า แล้วกด 'เริ่มโพสต์'", "info");

  // ---------- ขั้นตอนโพสต์ ----------
  function findBox() {
    const dialogs = document.querySelectorAll('div[role="dialog"]');
    const scope = dialogs.length ? dialogs[dialogs.length - 1] : document;
    for (const l of LABELS) {
      const c = scope.querySelectorAll(`div[role="textbox"][aria-label*="${l}"]`);
      if (c.length) return c[c.length - 1];
    }
    const c = scope.querySelectorAll('div[role="textbox"][contenteditable="true"]');
    return c.length ? c[c.length - 1] : null;
  }

  function fbClick(el) {
    el.scrollIntoView({ block: "center" });
    el.focus();
    el.click();
  }

  async function waitFor(fn, timeout, step = 300) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  const REMOVE_RE = /ลบ|นำ.*ออก|remove|delete/i;
  const NOT_SEND_RE = /อิโมจิ|สติ[กํ๊]?เกอร์|sticker|emoji|gif|แนบ|attach|photo|รูปภาพ|ภาพ|insert|camera|กล้อง|ลบ|remove|นำออก/i;

  // ส่วนประกอบ composer: ancestor ของช่องคอมเมนต์ที่มี input[type=file]
  function composerOf(box) {
    let el = box;
    for (let i = 0; i < 12 && el; i++) {
      if (el.querySelector && el.querySelector('input[type="file"]')) return el;
      el = el.parentElement;
    }
    return box.closest("form") || box.closest('div[role="dialog"]') || document.body;
  }
  function attachCount(scope) {
    const imgs = [...scope.querySelectorAll("img")].filter((i) => i.naturalWidth === 0 || i.width > 20).length;
    const rm = [...scope.querySelectorAll('[role="button"][aria-label]')].filter((b) => REMOVE_RE.test(b.getAttribute("aria-label"))).length;
    return imgs + rm * 10;
  }
  function removeButtons(scope) {
    return [...scope.querySelectorAll('[role="button"][aria-label]')].filter((b) => REMOVE_RE.test(b.getAttribute("aria-label")));
  }
  function findSend(comp) {
    const btns = [...comp.querySelectorAll('[role="button"][aria-label]')];
    for (const l of SUBMIT_LABELS) {
      const hit = btns.find((b) => b.getAttribute("aria-label") === l);
      if (hit) return hit;
    }
    const rest = btns.filter((b) => !NOT_SEND_RE.test(b.getAttribute("aria-label")));
    return rest.length ? rest[rest.length - 1] : null;
  }
  function diag(comp) {
    return [...comp.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).filter(Boolean).slice(0, 40).join(" | ");
  }

  // ลบพรีวิวรูปที่ค้างใต้ช่องพิมพ์ (กดปุ่มที่อยู่ติดกับรูปพรีวิว)
  function clearStale(box, area) {
    let removed = 0;
    const imgs = [...area.querySelectorAll("img")].filter((i) => (box.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) && i.width > 20);
    for (const img of imgs) {
      let el = img.parentElement;
      for (let k = 0; k < 4 && el && el !== area; k++, el = el.parentElement) {
        const b = [...el.querySelectorAll('[role="button"]')].find((x) => !x.contains(img) && !/แก้ไข|edit|ตอบกลับ|ถูกใจ/i.test(x.getAttribute("aria-label") || ""));
        if (b) { b.click(); removed++; break; }
      }
    }
    return removed;
  }

  async function postOne(file, caption) {
    let box = findBox();
    if (!box) throw new Error("ไม่พบช่องคอมเมนต์ (เลื่อนให้เห็นช่องคอมเมนต์ก่อน)");
    fbClick(box);
    await sleep(800);

    let comp = composerOf(box);
    // พรีวิวรูปอยู่นอกกรอบช่องพิมพ์ ต้องดูทั้งกล่องโพสต์/dialog
    const areaOf = (c) => {
      let a = c.closest('div[role="dialog"]');
      if (!a) { a = c; for (let i = 0; i < 5 && a.parentElement; i++) a = a.parentElement; }
      return a;
    };
    let area = areaOf(comp);

    // ถ้ามีรูปค้างอยู่ในช่องคอมเมนต์ (จากรอบที่ล้มเหลว) ต้องลบก่อน ไม่งั้นปุ่มแนบรูปจะหายไป
    const stale = clearStale(box, area);
    if (stale) {
      log(`พบรูปค้างในช่องคอมเมนต์ ${stale} รูป — ลบออกแล้ว`, "warn");
      await sleep(1200);
      box = findBox() || box;
      fbClick(box);
      await sleep(600);
      comp = composerOf(box);
      area = areaOf(comp);
    }
    // จำรูปทั้งหมดที่มีอยู่ก่อนแนบ เพื่อหา "รูปพรีวิว" ที่เพิ่มเข้ามาใหม่
    const beforeImgs = new Set(area.querySelectorAll("img"));
    const newPreview = () => {
      const fresh = [...area.querySelectorAll("img")].filter((i) => !beforeImgs.has(i));
      // พรีวิวอยู่ใต้ช่องพิมพ์ (คอมเมนต์เก่าอยู่เหนือขึ้นไป)
      return fresh.find((i) => box.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) || null;
    };

    const input = await waitFor(() => {
      const all = comp.querySelectorAll('input[type="file"]');
      return all.length ? all[all.length - 1] : null;
    }, 5000);
    if (!input) throw new Error("ไม่พบปุ่มแนบรูปในช่องคอมเมนต์ (อาจมีรูปค้างอยู่ กด × ลบรูปในช่องคอมเมนต์เองแล้วกดเริ่มใหม่) | พบ: " + diag(comp));

    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    // รอให้รูปแนบเข้าช่องคอมเมนต์ (พรีวิว/ปุ่มลบรูปขึ้น)
    const thumb = await waitFor(newPreview, 30000);
    const attached = !!thumb;
    if (!attached) throw new Error("รูปไม่ขึ้นพรีวิว | พบ: " + diag(area));
    await sleep(2500);

    if (caption) {
      box = findBox() || box;
      fbClick(box);
      document.execCommand("insertText", false, caption);
      await sleep(700);
    }

    // ส่ง: ลองปุ่มส่งก่อน แล้วค่อย Enter
    // ส่งสำเร็จ = พรีวิวรูปใต้ช่องพิมพ์ถูกเอาออกจากหน้า และช่องพิมพ์ว่าง
    const sent = () => !thumb.isConnected && !(box.innerText || "").trim();
    const btn = findSend(comp);
    if (btn) { btn.click(); await waitFor(sent, 8000); }
    if (!sent()) {
      fbClick(box);
      for (const t of ["keydown", "keypress", "keyup"])
        box.dispatchEvent(new KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
      await waitFor(sent, 10000);
    }
    if (!sent()) throw new Error("กดส่งไม่สำเร็จ | ปุ่มที่พบ: " + diag(area));
    await sleep(2500);
  }

  const key = (f) => `${f.name}|${f.size}`;
  const CLOSING_KEY = "__closing__";
  // ระบุ "โพสต์" ที่กำลังคอมเมนต์ (ไม่ใช่แค่ที่อยู่หน้า เพราะหน้าต่างโพสต์ซ้อนบนหน้ากลุ่มมี URL เดียวกันทุกโพสต์)
  const POST_RE = [/\/posts\/([^/?#&]+)/, /\/permalink\/(\d+)/, /[?&]story_fbid=([^&#]+)/, /[?&]multi_permalinks=([^&#]+)/, /[?&]fbid=(\d+)/, /\/(?:videos|reel)\/(\d+)/, /(pfbid[0-9A-Za-z]+)/];
  function postIdFrom(str) {
    for (const re of POST_RE) { const m = re.exec(str); if (m) return m[1]; }
    return null;
  }
  function currentPostId() {
    let id = postIdFrom(location.href);
    if (id) return id;
    const dialogs = document.querySelectorAll('div[role="dialog"]');
    const scope = dialogs.length ? dialogs[dialogs.length - 1] : document;
    for (const a of scope.querySelectorAll("a[href]")) {
      id = postIdFrom(a.getAttribute("href"));
      if (id) return id;
    }
    return null;
  }
  let storeKey = null;
  async function loadPosted() {
    const id = currentPostId();
    storeKey = "posted:" + (id || location.pathname + location.search);
    log(id ? `ตรวจพบโพสต์: ${id}` : "ตรวจไม่พบรหัสโพสต์ ใช้ที่อยู่หน้าแทน (ประวัติอาจปนกับโพสต์อื่นในหน้าเดียวกัน)", id ? "info" : "warn");
    const r = await chrome.storage.local.get(storeKey);
    return new Set(r[storeKey] || []);
  }
  async function savePosted(set) {
    await chrome.storage.local.set({ [storeKey]: [...set] });
  }

  function setRunning(on) {
    running = on;
    $("start").disabled = on;
    $("stop").disabled = !on;
    $("status").classList.toggle("on", on);
    for (const id of ["pickDir", "pickFiles", "clearSel", "cap", "closing", "dmin", "dmax", "limit"]) $(id).disabled = on;
  }
  function setProgress(done, total) {
    const pct = total ? Math.round((done / total) * 100) : 0;
    $("prog").classList.add("on");
    $("pcount").textContent = `${done} / ${total} รูป`;
    $("ppct").textContent = pct + "%";
    $("pbar").style.width = pct + "%";
  }

  $("start").onclick = async () => {
    if (running) return;
    if (!files.length) return log("กรุณาเลือกโฟลเดอร์หรือไฟล์รูปก่อน", "warn");
    const dmin = Math.max(1, +$("dmin").value || 2);
    const dmax = Math.max(dmin, +$("dmax").value || 5);
    const limit = +$("limit").value || 0;
    const useCap = $("cap").checked;

    const posted = await loadPosted();
    let todo = files.filter((f) => !posted.has(key(f)));
    if (limit) todo = todo.slice(0, limit);
    const postedCount = files.filter((f) => posted.has(key(f))).length;
    log(`ทั้งหมด ${files.length} รูป | โพสต์แล้ว ${postedCount} (จำไว้จากครั้งก่อน) | เหลือ ${todo.length}`, "info");
    const wantClosing = $("closing").checked && !posted.has(CLOSING_KEY);
    if (!todo.length && !wantClosing) return log("ไม่มีรูปที่ต้องโพสต์ เพราะโปรแกรมจำว่าโพสต์ครบแล้วในหน้านี้ — ถ้าต้องการโพสต์ใหม่ กด \"ล้างประวัติ โพสต์แล้ว\"", "warn");

    stopFlag = false;
    setRunning(true);
    setProgress(0, todo.length);
    let done = 0;
    for (let i = 0; i < todo.length; i++) {
      if (stopFlag) { log("หยุดตามคำสั่ง", "warn"); break; }
      const f = todo[i];
      log(`[${i + 1}/${todo.length}] ${f.name} ...`, "info");
      setTask(`กำลังโพสต์รูปที่ ${i + 1}: ${f.name}`);
      try {
        await postOne(f, useCap ? f.name.replace(/\.[^.]+$/, "") : "");
      } catch (e) {
        log(`ล้มเหลว: ${e.message}`, "err");
        log("หยุดเพื่อความปลอดภัย กดเริ่มใหม่ได้ (เลือกรูปซ้ำ ระบบจะข้ามรูปที่โพสต์แล้ว)", "warn");
        setTask("หยุดเพราะเกิดข้อผิดพลาด");
        break;
      }
      posted.add(key(f));
      await savePosted(posted);
      done++;
      setProgress(done, todo.length);
      log(`สำเร็จ: ${f.name}`, "ok");
      if (i < todo.length - 1) {
        const w = rand(dmin, dmax);
        setTask(`เตรียมรูปถัดไป (พัก ${Math.round(w)} วินาที)`);
        const end = Date.now() + w * 1000;
        while (Date.now() < end && !stopFlag) await sleep(300);
      }
    }
    // รูปปิดท้าย: โพสต์เมื่อรูปทั้งหมดที่เลือกลงครบแล้วเท่านั้น (ไม่ใช่ตอนหยุดกลางคัน/ติดขัด/จำกัดจำนวน)
    const allDone = !stopFlag && files.every((f) => posted.has(key(f)));
    if (allDone && wantClosing) {
      try {
        log("กำลังโพสต์รูปปิดท้าย...", "info");
        setTask("กำลังโพสต์รูปปิดท้าย");
        const blob = await (await fetch(chrome.runtime.getURL("closing.jpg"))).blob();
        await postOne(new File([blob], "closing.jpg", { type: "image/jpeg" }), "");
        posted.add(CLOSING_KEY);
        await savePosted(posted);
        log("สำเร็จ: รูปปิดท้าย", "ok");
      } catch (e) {
        log(`ล้มเหลว (รูปปิดท้าย): ${e.message}`, "err");
      }
    }
    setRunning(false);
    if (done === todo.length) setTask("โพสต์ครบทุกรูปแล้ว");
    log(`จบการทำงาน: โพสต์สำเร็จ ${done}/${todo.length} รูป`, done === todo.length ? "ok" : "warn");
  };
  $("resetPosted").onclick = async () => {
    if (running) return;
    if (!confirm("ล้างประวัติรูปที่โพสต์แล้วของหน้านี้? รอบต่อไปโปรแกรมจะโพสต์ทุกรูปใหม่ตั้งแต่ต้น (อาจทำให้รูปซ้ำ)")) return;
    const id = currentPostId();
    await chrome.storage.local.remove("posted:" + (id || location.pathname + location.search));
    log("ล้างประวัติโพสต์แล้วของหน้านี้เรียบร้อย", "ok");
    toast("ล้างประวัติแล้ว");
  };
  $("stop").onclick = () => {
    if (!running) return;
    if (!confirm("ต้องการหยุดการโพสต์หรือไม่?\nรูปที่โพสต์แล้วจะไม่ถูกโพสต์ซ้ำเมื่อเริ่มใหม่")) return;
    stopFlag = true;
    log("กำลังหยุด...", "warn");
  };
})();
