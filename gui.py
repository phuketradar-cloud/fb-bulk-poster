import queue
import threading
import tkinter as tk
from tkinter import filedialog, messagebox, scrolledtext, ttk
from pathlib import Path

import fb_bulk_post as core


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("โพสต์รูปสินค้า Facebook ทีละรูปอัตโนมัติ")
        self.geometry("760x620")
        self.q = queue.Queue()
        self.stop_ev = threading.Event()
        self.ready_ev = threading.Event()
        self.worker = None

        pad = {"padx": 10, "pady": 4}
        f = ttk.Frame(self)
        f.pack(fill="x", **pad)

        ttk.Label(f, text="1) โฟลเดอร์รูปสินค้า").grid(row=0, column=0, sticky="w")
        self.folder = tk.StringVar()
        ttk.Entry(f, textvariable=self.folder, width=70).grid(row=1, column=0, sticky="we")
        ttk.Button(f, text="เลือกโฟลเดอร์...", command=self.pick).grid(row=1, column=1, padx=6)
        self.count_lbl = ttk.Label(f, text="")
        self.count_lbl.grid(row=2, column=0, sticky="w")

        ttk.Label(f, text="2) ลิงก์โพสต์ที่จะคอมเมนต์รูป").grid(row=3, column=0, sticky="w", pady=(10, 0))
        self.url = tk.StringVar()
        ttk.Entry(f, textvariable=self.url, width=70).grid(row=4, column=0, sticky="we")
        f.columnconfigure(0, weight=1)

        o = ttk.LabelFrame(self, text="ตัวเลือก")
        o.pack(fill="x", **pad)
        self.caption = tk.BooleanVar(value=True)
        ttk.Checkbutton(o, text="ใช้ชื่อไฟล์เป็นแคปชั่น (เช่น ราคา)", variable=self.caption).grid(row=0, column=0, columnspan=4, sticky="w", padx=6, pady=3)
        self.dmin, self.dmax, self.limit = tk.StringVar(value="25"), tk.StringVar(value="60"), tk.StringVar(value="0")
        ttk.Label(o, text="พักระหว่างรูป (วินาที) ต่ำสุด").grid(row=1, column=0, sticky="e", padx=4)
        ttk.Entry(o, textvariable=self.dmin, width=5).grid(row=1, column=1)
        ttk.Label(o, text="สูงสุด").grid(row=1, column=2, sticky="e", padx=4)
        ttk.Entry(o, textvariable=self.dmax, width=5).grid(row=1, column=3)
        ttk.Label(o, text="โพสต์แค่ N รูปแรก (0 = ทั้งหมด, ใช้ลอง)").grid(row=2, column=0, sticky="e", padx=4, pady=3)
        ttk.Entry(o, textvariable=self.limit, width=5).grid(row=2, column=1)

        b = ttk.Frame(self)
        b.pack(fill="x", **pad)
        self.start_btn = ttk.Button(b, text="▶ เริ่มโพสต์", command=self.start)
        self.start_btn.pack(side="left")
        self.ready_btn = ttk.Button(b, text="✔ พร้อมแล้ว (ล็อกอินเสร็จ เห็นช่องคอมเมนต์)", command=self.ready_ev.set, state="disabled")
        self.ready_btn.pack(side="left", padx=8)
        self.stop_btn = ttk.Button(b, text="■ หยุด", command=self.stop, state="disabled")
        self.stop_btn.pack(side="left")

        self.log_box = scrolledtext.ScrolledText(self, height=18, state="disabled")
        self.log_box.pack(fill="both", expand=True, **pad)
        self.log("ขั้นตอน: เลือกโฟลเดอร์ > วางลิงก์โพสต์ > เริ่มโพสต์ > ล็อกอินใน Chrome ที่เปิดขึ้น > กด 'พร้อมแล้ว'")
        self.log("แนะนำให้ลองตั้ง 'โพสต์แค่ N รูปแรก' = 2 ก่อนรันจริง")
        self.after(200, self.pump)

    def pick(self):
        d = filedialog.askdirectory()
        if d:
            self.folder.set(d)
            n = len(core.list_images(Path(d)))
            self.count_lbl.config(text=f"พบรูป {n} ไฟล์")

    def log(self, msg):
        self.log_box.config(state="normal")
        self.log_box.insert("end", msg + "\n")
        self.log_box.see("end")
        self.log_box.config(state="disabled")

    def pump(self):
        try:
            while True:
                kind, val = self.q.get_nowait()
                if kind == "log":
                    self.log(val)
                elif kind == "ready_on":
                    self.ready_btn.config(state="normal")
                elif kind == "done":
                    self.start_btn.config(state="normal")
                    self.stop_btn.config(state="disabled")
                    self.ready_btn.config(state="disabled")
        except queue.Empty:
            pass
        self.after(200, self.pump)

    def start(self):
        folder, url = self.folder.get().strip(), self.url.get().strip()
        if not Path(folder).is_dir():
            return messagebox.showerror("ผิดพลาด", "กรุณาเลือกโฟลเดอร์รูป")
        if not url.startswith("http"):
            return messagebox.showerror("ผิดพลาด", "กรุณาวางลิงก์โพสต์ (ขึ้นต้น https://)")
        try:
            dmin, dmax, limit = float(self.dmin.get()), float(self.dmax.get()), int(self.limit.get())
        except ValueError:
            return messagebox.showerror("ผิดพลาด", "ตัวเลขตัวเลือกไม่ถูกต้อง")
        if dmin < 10 and not messagebox.askyesno("เสี่ยง", "พักน้อยกว่า 10 วินาที เสี่ยงโดน Facebook จำกัดบัญชี ต้องการต่อหรือไม่?"):
            return
        self.stop_ev.clear()
        self.ready_ev.clear()
        self.start_btn.config(state="disabled")
        self.stop_btn.config(state="normal")

        def wait_ready():
            self.q.put(("ready_on", None))
            while not self.ready_ev.is_set():
                if self.stop_ev.is_set():
                    raise SystemExit
                self.ready_ev.wait(0.3)

        def work():
            try:
                core.run_job(folder, url, self.caption.get(), dmin, dmax, 5, limit,
                             log=lambda m: self.q.put(("log", m)),
                             wait_ready=wait_ready, stop=self.stop_ev)
            except SystemExit:
                self.q.put(("log", "ยกเลิก"))
            except Exception as e:
                self.q.put(("log", f"เกิดข้อผิดพลาด: {e}"))
            self.q.put(("done", None))

        self.worker = threading.Thread(target=work, daemon=True)
        self.worker.start()

    def stop(self):
        self.stop_ev.set()
        self.log("กำลังหยุด...")


if __name__ == "__main__":
    App().mainloop()
