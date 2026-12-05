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
  let running = false;
  let stopFlag = false;

  // ---------- UI (shadow DOM กัน CSS ชนกับ Facebook) ----------
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:70px;right:16px;z-index:2147483647;display:none";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
  <style>
    .box{width:340px;font:14px system-ui,sans-serif;background:#fff;color:#222;border:1px solid #ccc;border-radius:10px;box-shadow:0 6px 24px #0004;padding:12px}
    h3{margin:0 0 8px;font-size:15px;display:flex;justify-content:space-between}
    button{cursor:pointer;border:0;border-radius:6px;padding:7px 10px;font-size:13px}
    .p{background:#1877f2;color:#fff}.d{background:#e4e6eb}.r{background:#d93025;color:#fff}
    label{display:block;margin:6px 0}input[type=number]{width:52px}
    #log{height:150px;overflow:auto;background:#f5f6f7;border-radius:6px;padding:6px;font-size:12px;white-space:pre-wrap;margin-top:8px}
    .row{display:flex;gap:6px;flex-wrap:wrap}
  </style>
  <div class="box">
    <h3>โพสต์รูปทีละรูป <button class="d" id="close">✕</button></h3>
    <div class="row">
      <button class="d" id="pickDir">📁 เลือกโฟลเดอร์</button>
      <button class="d" id="pickFiles">🖼 เลือกไฟล์รูป</button>
    </div>
    <div id="count" style="margin:6px 0;color:#555">ยังไม่ได้เลือกรูป</div>
    <label><input type="checkbox" id="cap" checked> ใช้ชื่อไฟล์เป็นแคปชั่น (เช่น ราคา)</label>
    <label>พักระหว่างรูป <input type="number" id="dmin" value="25" min="5"> - <input type="number" id="dmax" value="60" min="5"> วินาที</label>
    <label>โพสต์แค่ <input type="number" id="limit" value="0" min="0"> รูปแรก (0 = ทั้งหมด)</label>
    <div class="row">
      <button class="p" id="start">▶ เริ่มโพสต์</button>
      <button class="r" id="stop" disabled>■ หยุด</button>
    </div>
    <div style="font-size:12px;color:#777;margin-top:6px">เปิดหน้าโพสต์ที่จะคอมเมนต์ให้เห็นช่องคอมเมนต์ก่อนกดเริ่ม</div>
    <div id="log"></div>
  </div>`;
  document.documentElement.appendChild(host);
  const $ = (id) => root.getElementById(id);
  const log = (m) => { const l = $("log"); l.textContent += m + "\n"; l.scrollTop = l.scrollHeight; };

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === "toggle-panel") host.style.display = host.style.display === "none" ? "block" : "none";
  });
  $("close").onclick = () => (host.style.display = "none");

  function pick(dir) {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.multiple = true;
    inp.accept = "image/*";
    if (dir) inp.webkitdirectory = true;
    inp.onchange = () => {
      files = [...inp.files].filter((f) => IMG_RE.test(f.name)).sort(natural);
      $("count").textContent = `เลือกแล้ว ${files.length} รูป`;
    };
    inp.click();
  }
  $("pickDir").onclick = () => pick(true);
  $("pickFiles").onclick = () => pick(false);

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

  async function postOne(file, caption) {
    let box = findBox();
    if (!box) throw new Error("ไม่พบช่องคอมเมนต์ (เลื่อนให้เห็นช่องคอมเมนต์ก่อน)");
    fbClick(box);
    await sleep(800);

    const comp = composerOf(box);
    // พรีวิวรูปอยู่นอกกรอบช่องพิมพ์ ต้องดูทั้งกล่องโพสต์/dialog
    let area = comp.closest('div[role="dialog"]');
    if (!area) { area = comp; for (let i = 0; i < 5 && area.parentElement; i++) area = area.parentElement; }
    // เคลียร์รูปที่ค้างจากรอบก่อน
    for (const r of removeButtons(area)) { r.click(); await sleep(400); }
    const before = attachCount(area);

    const input = await waitFor(() => {
      const all = comp.querySelectorAll('input[type="file"]');
      return all.length ? all[all.length - 1] : null;
    }, 5000);
    if (!input) throw new Error("ไม่พบปุ่มแนบรูปในช่องคอมเมนต์ | พบ: " + diag(comp));

    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    // รอให้รูปแนบเข้าช่องคอมเมนต์ (พรีวิว/ปุ่มลบรูปขึ้น)
    const attached = await waitFor(() => attachCount(area) > before, 30000);
    if (!attached) throw new Error("รูปไม่ขึ้นพรีวิว | พบ: " + diag(area));
    await sleep(2500);

    if (caption) {
      box = findBox() || box;
      fbClick(box);
      document.execCommand("insertText", false, caption);
      await sleep(700);
    }

    // ส่ง: ลองปุ่มส่งก่อน แล้วค่อย Enter
    const sent = () => removeButtons(area).length === 0 && !(box.innerText || "").trim();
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
  async function loadPosted() {
    const k = "posted:" + location.pathname;
    const r = await chrome.storage.local.get(k);
    return new Set(r[k] || []);
  }
  async function savePosted(set) {
    await chrome.storage.local.set({ ["posted:" + location.pathname]: [...set] });
  }

  $("start").onclick = async () => {
    if (running) return;
    if (!files.length) return log("กรุณาเลือกโฟลเดอร์หรือไฟล์รูปก่อน");
    const dmin = Math.max(5, +$("dmin").value || 25);
    const dmax = Math.max(dmin, +$("dmax").value || 60);
    const limit = +$("limit").value || 0;
    const useCap = $("cap").checked;

    const posted = await loadPosted();
    let todo = files.filter((f) => !posted.has(key(f)));
    if (limit) todo = todo.slice(0, limit);
    log(`ทั้งหมด ${files.length} รูป | โพสต์แล้ว ${posted.size} | เหลือ ${todo.length}`);
    if (!todo.length) return;

    running = true; stopFlag = false;
    $("start").disabled = true; $("stop").disabled = false;
    for (let i = 0; i < todo.length; i++) {
      if (stopFlag) { log("หยุดตามคำสั่ง"); break; }
      const f = todo[i];
      log(`[${i + 1}/${todo.length}] ${f.name} ...`);
      try {
        await postOne(f, useCap ? f.name.replace(/\.[^.]+$/, "") : "");
      } catch (e) {
        log(`ล้มเหลว: ${e.message}\nหยุดเพื่อความปลอดภัย กดเริ่มใหม่ได้ (เลือกรูปซ้ำ ระบบจะข้ามรูปที่โพสต์แล้ว)`);
        break;
      }
      posted.add(key(f));
      await savePosted(posted);
      log("   สำเร็จ");
      if (i < todo.length - 1) {
        const w = rand(dmin, dmax);
        log(`   พัก ${Math.round(w)} วินาที`);
        const end = Date.now() + w * 1000;
        while (Date.now() < end && !stopFlag) await sleep(500);
      }
    }
    running = false;
    $("start").disabled = false; $("stop").disabled = true;
    log("จบการทำงาน");
  };
  $("stop").onclick = () => { stopFlag = true; log("กำลังหยุด..."); };
})();
