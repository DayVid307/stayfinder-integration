import { ActionIcon, Button, Group, Paper, Text, TextInput, Title } from "@mantine/core";
import { IconSend, IconSparkles } from "@tabler/icons-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { type Card, getSuggestions, sendMessage } from "../shared/api";
import { newId } from "../shared/ids";
import { OfferCard } from "../shared/offer-card";

const MAX_MESSAGE_LENGTH = 2000; // the server refuses longer messages

interface Message {
  from: "user" | "assistant" | "error";
  text: string;
  offer?: Card | null;
}

/** `visible` is false while the assistant is collapsed. The panel stays mounted, so nothing is lost. */
export function ChatPanel({ userId, visible }: { userId: string; visible: boolean }) {
  const [conversationId] = useState(newId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsFailed, setSuggestionsFailed] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getSuggestions().then(setSuggestions, () => setSuggestionsFailed(true));
  }, []);

  // Keep the newest message in view. A hidden list can't scroll, so also do it when shown again.
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages, waiting, visible]);

  function addMessage(message: Message): void {
    setMessages((current) => [...current, message]);
  }

  /** Returns whether the message got an answer. */
  async function send(text: string): Promise<boolean> {
    input.current?.focus(); // the clicked button is disabled while waiting and would lose focus
    setWaiting(true);
    addMessage({ from: "user", text });
    try {
      const { reply, offer } = await sendMessage(userId, conversationId, text);
      addMessage({ from: "assistant", text: reply, offer });
      return true;
    } catch {
      addMessage({ from: "error", text: "Couldn't reach the server. Please try again." });
      return false;
    } finally {
      setWaiting(false);
    }
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault(); // the browser would reload the page
    const text = draft.trim();
    if (waiting || !text) return;
    setDraft("");
    const answered = await send(text);
    // Give the text back to try again, unless something new was typed meanwhile.
    if (!answered) setDraft((current) => current || text);
  }

  return (
    <div className="chat-panel">
      <Group gap="xs">
        <IconSparkles size={20} color="var(--mantine-primary-color-filled)" aria-hidden />
        <Title order={2} size="h4">
          Assistant
        </Title>
      </Group>

      {/* A log: screen readers announce new messages. tabIndex lets the keyboard scroll it. */}
      <div ref={list} className="messages" role="log" aria-label="Conversation" tabIndex={0}>
        {messages.map(({ from, text, offer }, index) => (
          <div key={index} className="message">
            <Paper className={`bubble from-${from}`}>{text}</Paper>
            {offer && <OfferCard card={offer} />}
          </div>
        ))}
        {waiting && (
          <div className="message">
            <Paper className="bubble from-assistant">Thinking...</Paper>
          </div>
        )}
      </div>

      {suggestionsFailed && (
        <Text size="sm">Couldn't load the examples. Refresh the page to try again.</Text>
      )}
      {suggestions.length > 0 && (
        <Group gap="xs" role="group" aria-label="Examples">
          <Text size="sm" c="gray.7" w="100%">
            Try one of these:
          </Text>
          {suggestions.map((sentence) => (
            <Button
              key={sentence}
              className="suggestion"
              variant="light"
              size="compact-sm"
              radius="xl"
              disabled={waiting}
              onClick={() => void send(sentence)}
            >
              {sentence}
            </Button>
          ))}
        </Group>
      )}

      <form className="message-form" onSubmit={(event) => void submit(event)}>
        <TextInput
          ref={input}
          label="Message"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          maxLength={MAX_MESSAGE_LENGTH}
          autoComplete="off"
        />
        <ActionIcon type="submit" size="input-sm" aria-label="Send" disabled={waiting}>
          <IconSend size={18} />
        </ActionIcon>
      </form>
    </div>
  );
}
