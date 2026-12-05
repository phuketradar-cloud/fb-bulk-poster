"""
Facebook bulk photo poster
เลือกโฟลเดอร์ -> โพสต์รูปทีละรูป (เป็นคอมเมนต์ใต้โพสต์ตลาดนัด หรือโพสต์ลงกลุ่ม) จนครบ

ใช้ Chrome จริงของคุณ (login เองครั้งเดียว ไม่เก็บรหัสผ่านที่ไหน)
ชื่อไฟล์ใช้เป็นแคปชั่นได้ เช่น  "Raphael TMNT 700.jpg" -> "Raphael TMNT 700"

ตัวอย่าง:
  python fb_bulk_post.py --folder "D:\\สินค้า\\ล็อต1" --post-url "https://www.facebook.com/groups/.../posts/..."
  python fb_bulk_post.py --folder "D:\\สินค้า\\ล็อต1" --mode group --group-url "https://www.facebook.com/groups/xxxx"
"""
import argparse
import json
import random
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
PROFILE_DIR = Path(__file__).parent / ".chrome-profile"

COMMENT_BOX_LABELS = [
    "แสดงความคิดเห็น", "เขียนความคิดเห็น", "Write a comment", "Write a public comment",
    "Comment as", "ตอบกลับ",
]


def list_images(folder: Path):
    files = [p for p in folder.iterdir() if p.suffix.lower() in IMG_EXT]
    # เรียงตามชื่อแบบธรรมชาติ (1,2,10)
    import re
    key = lambda p: [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", p.stem)]
    return sorted(files, key=key)


def find_comment_box(scope):
    for label in COMMENT_BOX_LABELS:
        loc = scope.locator(f'div[role="textbox"][aria-label*="{label}"]')
        if loc.count():
            return loc.last
    loc = scope.locator('div[role="textbox"][contenteditable="true"]')
    return loc.last if loc.count() else None


def post_one(page, img: Path, caption: str, upload_wait: float):
    scope = page.locator('div[role="dialog"]')
    scope = scope.last if scope.count() else page.locator("body")
    box = find_comment_box(scope)
    if box is None:
        raise RuntimeError("ไม่พบช่องคอมเมนต์ (Facebook อาจเปลี่ยนหน้าตา)")
    box.scroll_into_view_if_needed()
    box.click()
    time.sleep(0.8)

    # input[type=file] ของฟอร์มคอมเมนต์ จะโผล่หลังคลิกช่อง
    form = box.locator("xpath=ancestor::form[1]")
    file_input = form.locator('input[type="file"]') if form.count() else scope.locator('input[type="file"]')
    if not file_input.count():
        raise RuntimeError("ไม่พบปุ่มแนบรูปในช่องคอมเมนต์")
    file_input.last.set_input_files(str(img))

    # รอให้พรีวิวรูปขึ้น (รูปใหญ่ใช้เวลาอัปโหลด)
    time.sleep(upload_wait)
    if caption:
        box.click()
        page.keyboard.type(caption, delay=random.randint(25, 70))
    time.sleep(0.8)
    page.keyboard.press("Enter")
    time.sleep(2.5)


def run_job(folder, post_url, use_caption=True, delay_min=25, delay_max=60,
            upload_wait=5, limit=0, log=print, wait_ready=None, stop=None):
    """รันงานโพสต์ทั้งหมด ใช้ร่วมกันทั้ง CLI และ GUI"""
    folder = Path(folder)
    images = list_images(folder)
    state_file = folder / ".fb_posted.json"
    posted = set(json.loads(state_file.read_text(encoding="utf-8"))) if state_file.exists() else set()
    todo = [p for p in images if p.name not in posted]
    if limit:
        todo = todo[:limit]
    log(f"พบ {len(images)} รูป | โพสต์แล้ว {len(posted)} | เหลือ {len(todo)}")
    if not todo:
        return
    with sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(
            str(PROFILE_DIR), channel="chrome", headless=False,
            viewport={"width": 1280, "height": 900}, locale="th-TH",
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(post_url)
        log("ล็อกอิน Facebook (ถ้ายังไม่ได้) และเลื่อนให้เห็นช่องคอมเมนต์ แล้วกด 'พร้อมแล้ว'")
        wait_ready()
        for i, img in enumerate(todo, 1):
            if stop and stop.is_set():
                log("หยุดตามคำสั่ง")
                break
            log(f"[{i}/{len(todo)}] {img.name} ...")
            try:
                post_one(page, img, img.stem if use_caption else "", upload_wait)
            except (RuntimeError, PWTimeout) as e:
                log(f"ล้มเหลว: {e} -- หยุดเพื่อความปลอดภัย กดเริ่มใหม่ได้ จะข้ามรูปที่โพสต์แล้ว")
                break
            posted.add(img.name)
            state_file.write_text(json.dumps(sorted(posted), ensure_ascii=False), encoding="utf-8")
            log("   สำเร็จ")
            if i < len(todo):
                wait = random.uniform(delay_min, delay_max)
                log(f"   พัก {wait:.0f} วินาที")
                end = time.time() + wait
                while time.time() < end:
                    if stop and stop.is_set():
                        break
                    time.sleep(0.5)
        ctx.close()
    log("เสร็จสิ้น")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--folder", required=True)
    ap.add_argument("--post-url", required=True)
    ap.add_argument("--no-caption", action="store_true")
    ap.add_argument("--delay-min", type=float, default=25)
    ap.add_argument("--delay-max", type=float, default=60)
    ap.add_argument("--upload-wait", type=float, default=5)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    if not Path(a.folder).is_dir():
        sys.exit("ไม่พบโฟลเดอร์")
    if a.dry_run:
        for p in list_images(Path(a.folder)):
            print(p.name)
        return
    run_job(a.folder, a.post_url, not a.no_caption, a.delay_min, a.delay_max, a.upload_wait,
            a.limit, wait_ready=lambda: input("กด Enter เมื่อพร้อม... "))


if __name__ == "__main__":
    main()
