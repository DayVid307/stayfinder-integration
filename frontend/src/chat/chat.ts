import { createChatPanel } from "./chat-panel";
import { newId, startNewUser } from "../shared/ids";

document.querySelector("aside")?.append(createChatPanel(startNewUser(), newId()));
