// Bait's right-click menu: "Check with Bait" on selected text opens the side panel and hands it the text.
// The text goes to chrome.storage.session (in memory, this browser only), never to a server.
const MENU = "bait-check";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: MENU, title: "Check with Bait, on this computer", contexts: ["selection"] });
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU || tab?.windowId === undefined) return;
  // Open the panel first, in the same turn as the click: Chrome only lets a user's click open a side panel.
  void chrome.sidePanel.open({ windowId: tab.windowId });
  void chrome.storage.session.set({ pending: { text: (info.selectionText ?? "").slice(0, 5000), at: Date.now() } });
});
