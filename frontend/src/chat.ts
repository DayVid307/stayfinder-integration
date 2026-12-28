import { createChatPanel } from "./chat-panel";
import { newId, startNewUser } from "./ids";

document.querySelector("aside")?.append(createChatPanel(startNewUser(), newId()));
