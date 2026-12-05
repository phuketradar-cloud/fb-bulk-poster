chrome.action.onClicked.addListener((tab) => {
  if (!tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "toggle-panel" }).catch(() => {
    // หน้าที่เปิดอยู่ไม่ใช่ Facebook หรือยังไม่โหลดเสร็จ
    chrome.action.setBadgeText({ text: "FB?", tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab.id }), 2500);
  });
});
