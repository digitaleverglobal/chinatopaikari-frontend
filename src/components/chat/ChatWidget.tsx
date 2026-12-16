"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useCustomer } from "@/context/CustomerContext";
import { fetchChatHistory, postChatMessage } from "@/services/chatService";
import ChatCards from "./ChatCards";
import { chatFont } from "./chatFont";
import type {
  ChatItem,
  ChatOrderSummaryCard,
  ChatProductCard,
} from "./chatTypes";
import styles from "./ChatWidget.module.css";

const STORAGE_KEY = "holygift_chat_conversation_id";
const GREETING =
  "আসসালামু আলাইকুম! আমি China To Paikari-এর সহকারী। পণ্য খোঁজা, কার্ট, অর্ডার বা ডেলিভারির প্রশ্ন — বাংলা বা English-এ লিখুন।";

// localStorage can be blocked (private mode, storage disabled); the chat still works without it.
const readStoredId = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeStoredId = (id: string | null) => {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
};

let itemCounter = 0;
const newItem = (
  role: ChatItem["role"],
  text: string,
  extra: Partial<ChatItem> = {},
): ChatItem => ({
  id: `m${Date.now()}-${itemCounter++}`,
  role,
  text,
  ...extra,
});

export default function ChatWidget() {
  const { token, ready } = useCustomer();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [resolvedTokens, setResolvedTokens] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const conversationIdRef = useRef<string | null>(null);
  const restoredRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  // Restore the saved conversation once the customer session has loaded, so a logged-in
  // conversation is not mistaken for a guest one on refresh.
  useEffect(() => {
    if (!ready || restoredRef.current) return;
    restoredRef.current = true;
    const stored = readStoredId();
    if (!stored) return;
    conversationIdRef.current = stored;
    fetchChatHistory(stored, token)
      .then((history) => {
        setItems(
          history.messages.map((m) =>
            newItem(m.role, m.text, m.cards ? { cards: m.cards } : {}),
          ),
        );
      })
      .catch(() => {
        // Conversation gone or belongs to another session: start fresh.
        conversationIdRef.current = null;
        writeStoredId(null);
      });
  }, [ready, token]);

  // Keeps order-summary expiry current without calling Date.now() during render.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (listRef.current)
      listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [items, busy, open]);

  const send = useCallback(
    async (text: string, shownText?: string) => {
      const message = text.trim();
      if (!message || busy) return;
      setItems((prev) => [...prev, newItem("user", shownText ?? message)]);
      setBusy(true);
      try {
        const reply = await postChatMessage(
          { message, conversationId: conversationIdRef.current ?? undefined },
          token,
        );
        conversationIdRef.current = reply.conversationId;
        writeStoredId(reply.conversationId);
        setItems((prev) => [
          ...prev,
          newItem("assistant", reply.reply, {
            cards: reply.cards,
            handoff: reply.handoff,
          }),
        ]);
      } catch (error) {
        const messageText =
          error instanceof Error
            ? error.message
            : "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।";
        if (/conversation not found/i.test(messageText)) {
          conversationIdRef.current = null;
          writeStoredId(null);
        }
        setItems((prev) => [...prev, newItem("error", messageText)]);
      } finally {
        setBusy(false);
      }
    },
    [busy, token],
  );

  const newChat = () => {
    conversationIdRef.current = null;
    writeStoredId(null);
    setItems([]);
    setResolvedTokens([]);
  };

  const handleAddToCart = (card: ChatProductCard) => {
    send(
      `I want to add "${card.name}" (product #${card.id}) to my cart. Ask me for size or colour if needed.`,
      `"${card.name}" কার্টে দিন`,
    );
  };

  // The confirmation token is sent to the server but not shown in the bubble.
  const handleConfirm = (card: ChatOrderSummaryCard) => {
    setResolvedTokens((prev) => [...prev, card.confirmationToken]);
    send(
      `Yes, I confirm this order. confirmationToken=${card.confirmationToken}`,
      "অর্ডার কনফার্ম করছি",
    );
  };

  // Dismissing is local only: an unconfirmed summary never creates an order.
  const handleDismiss = (card: ChatOrderSummaryCard) => {
    setResolvedTokens((prev) => [...prev, card.confirmationToken]);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = input;
    setInput("");
    send(text);
  };

  return (
    <div className={`${chatFont.variable} ${chatFont.className}`}>
      {!open && (
        <button
          type="button"
          className={styles.launcher}
          aria-label="Open chat"
          onClick={() => setOpen(true)}
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" />
          </svg>
        </button>
      )}

      {open && (
        <section
          className={styles.panel}
          role="dialog"
          aria-label="China To Paikari chat"
        >
          <header className={styles.header}>
            <span className={styles.headerTitle}>China To Paikari সহায়তা</span>
            <div className={styles.headerActions}>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={newChat}
                disabled={busy}
              >
                নতুন চ্যাট
              </button>
              <button
                type="button"
                className={styles.ghostButton}
                aria-label="Close chat"
                onClick={() => setOpen(false)}
              >
                ✕
              </button>
            </div>
          </header>

          <div className={styles.messages} ref={listRef}>
            <div className={`${styles.bubble} ${styles.assistantBubble}`}>
              {GREETING}
            </div>
            {items.map((item) => (
              <div key={item.id} className={styles.msgGroup}>
                <div
                  className={`${styles.bubble} ${
                    item.role === "user"
                      ? styles.userBubble
                      : item.role === "error"
                        ? styles.errorBubble
                        : styles.assistantBubble
                  }`}
                >
                  {item.text}
                </div>
                {item.role === "assistant" &&
                  item.cards &&
                  item.cards.length > 0 && (
                    <ChatCards
                      cards={item.cards}
                      resolvedTokens={resolvedTokens}
                      busy={busy}
                      now={now}
                      onAddToCart={handleAddToCart}
                      onConfirm={handleConfirm}
                      onDismiss={handleDismiss}
                    />
                  )}
                {item.handoff && (
                  <div className={styles.handoffNote}>
                    একজন স্টাফ সদস্যকে জানানো হয়েছে।
                  </div>
                )}
              </div>
            ))}
            {busy && <div className={styles.typing}>লিখছি…</div>}
          </div>

          <form className={styles.composer} onSubmit={submit}>
            <input
              className={styles.input}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="এখানে লিখুন… / Type here…"
              maxLength={1000}
              disabled={busy}
              aria-label="Message"
            />
            <button
              type="submit"
              className={styles.sendButton}
              disabled={busy || !input.trim()}
            >
              পাঠান
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
