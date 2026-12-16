// Shapes returned by the backend chat endpoint (app/modules/chat). Prices and totals in these
// objects are computed by the server from the database; the UI only displays them.

export interface ChatProductCard {
  type: "product";
  id: number;
  name: string;
  price: number;
  image: string | null;
  url: string;
  inStock: boolean;
}

export interface ChatOrderLine {
  name: string;
  options: Record<string, string>;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ChatOrderSummaryCard {
  type: "order_summary";
  items: ChatOrderLine[];
  subtotal: number;
  deliveryCharge: number;
  total: number;
  paymentMethod: string;
  address: string;
  district: string;
  confirmationToken: string;
  expiresAt: string;
}

export type ChatCard = ChatProductCard | ChatOrderSummaryCard;

export interface ChatReply {
  conversationId: string;
  reply: string;
  cards: ChatCard[];
  handoff: boolean;
  degraded?: boolean;
}

export interface ChatHistory {
  conversationId: string;
  messages: { role: "user" | "assistant"; text: string; cards?: ChatCard[] }[];
}

export interface ChatItem {
  id: string;
  role: "user" | "assistant" | "error";
  text: string;
  cards?: ChatCard[];
  handoff?: boolean;
}
