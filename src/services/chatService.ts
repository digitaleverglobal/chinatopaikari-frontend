import { apiFetch } from "@/lib/api";
import type { ChatHistory, ChatReply } from "@/components/chat/chatTypes";

// Token is optional: guests can search and ask FAQs; the server decides what they may do.
const authHeaders = (token?: string | null): HeadersInit | undefined =>
  token ? { Authorization: `Bearer ${token}` } : undefined;

export async function postChatMessage(
  body: { message: string; conversationId?: string },
  token?: string | null,
): Promise<ChatReply> {
  const res = await apiFetch<{ status: string; data: ChatReply }>("/chat", {
    method: "POST",
    body: JSON.stringify(body),
    headers: authHeaders(token),
  }, 45_000);
  return res.data;
}

export async function fetchChatHistory(conversationId: string, token?: string | null): Promise<ChatHistory> {
  const res = await apiFetch<{ status: string; data: ChatHistory }>(
    `/chat/conversations/${encodeURIComponent(conversationId)}`,
    { headers: authHeaders(token) },
  );
  return res.data;
}
