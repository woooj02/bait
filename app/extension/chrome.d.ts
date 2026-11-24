// The few extension APIs Bait uses (avoids a dependency on @types/chrome).
declare namespace chrome {
  namespace runtime { const onInstalled: { addListener(cb: () => void): void } }
  namespace contextMenus {
    function create(p: { id: string; title: string; contexts: string[] }): void;
    const onClicked: { addListener(cb: (info: { menuItemId: string | number; selectionText?: string }, tab?: { id?: number; windowId?: number }) => void): void };
  }
  namespace sidePanel {
    function open(o: { windowId?: number; tabId?: number }): Promise<void>;
    function setPanelBehavior(o: { openPanelOnActionClick: boolean }): Promise<void>;
  }
  namespace storage {
    interface Change { newValue?: unknown; oldValue?: unknown }
    interface Area {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(key: string): Promise<void>;
      onChanged: { addListener(cb: (changes: Record<string, Change>) => void): void };
    }
    const session: Area;
  }
}
