import { useState } from "react";
import { ChatPanel } from "../chat/chat-panel";
import { newId } from "../shared/ids";
import { BrowserWindow } from "./browser-window";

/** The mock browser with the assistant beside it. Both share a user, who is new on every load. */
export function App() {
  const [userId] = useState(newId);
  const [assistantOpen, setAssistantOpen] = useState(true);
  return (
    <div className="app">
      <BrowserWindow
        userId={userId}
        assistantOpen={assistantOpen}
        onToggleAssistant={() => setAssistantOpen(!assistantOpen)}
      />
      {/* Hidden, not removed, so the conversation and a half-typed message are kept. */}
      <aside id="assistant" className="assistant" aria-label="Assistant" hidden={!assistantOpen}>
        <ChatPanel userId={userId} visible={assistantOpen} />
      </aside>
    </div>
  );
}
