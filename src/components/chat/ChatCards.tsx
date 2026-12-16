"use client";
import type { ChatCard, ChatOrderSummaryCard, ChatProductCard } from "./chatTypes";
import styles from "./ChatWidget.module.css";

export const formatTaka = (value: number) =>
  `৳${Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

interface Props {
  cards: ChatCard[];
  /** Order-summary tokens the customer has already confirmed or dismissed. */
  resolvedTokens: string[];
  busy: boolean;
  /** Current time in ms, kept by the widget so render stays pure. */
  now: number;
  onAddToCart: (card: ChatProductCard) => void;
  onConfirm: (card: ChatOrderSummaryCard) => void;
  onDismiss: (card: ChatOrderSummaryCard) => void;
}

function ProductCardView({ card, busy, onAddToCart }: { card: ChatProductCard; busy: boolean; onAddToCart: Props["onAddToCart"] }) {
  return (
    <div className={styles.productCard}>
      {card.image ? (
        // Product images come from the backend (/images or Spaces CDN); plain img avoids remote image config.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.image} alt={card.name} className={styles.productImage} loading="lazy" />
      ) : (
        <div className={styles.productImage} aria-hidden="true" />
      )}
      <div className={styles.productBody}>
        <div className={styles.productName}>{card.name}</div>
        <div className={styles.productMeta}>
          <span>{formatTaka(card.price)}</span>
          <span className={card.inStock ? styles.inStock : styles.outOfStock}>
            {card.inStock ? "স্টক আছে" : "স্টক নেই"}
          </span>
        </div>
        <div className={styles.productActions}>
          <a href={card.url} className={styles.linkButton} target="_blank" rel="noopener noreferrer">
            দেখুন
          </a>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={busy || !card.inStock}
            onClick={() => onAddToCart(card)}
          >
            কার্টে দিন
          </button>
        </div>
      </div>
    </div>
  );
}

function OrderSummaryView({
  card, resolved, expired, busy, onConfirm, onDismiss,
}: { card: ChatOrderSummaryCard; resolved: boolean; expired: boolean; busy: boolean; onConfirm: Props["onConfirm"]; onDismiss: Props["onDismiss"] }) {
  return (
    <div className={styles.orderCard}>
      <div className={styles.orderTitle}>অর্ডারের সারাংশ</div>
      <ul className={styles.orderLines}>
        {card.items.map((item, index) => (
          <li key={`${item.name}-${index}`}>
            <span>
              {item.name}
              {Object.keys(item.options || {}).length > 0 && (
                <small className={styles.muted}> ({Object.values(item.options).join(", ")})</small>
              )}
              <small className={styles.muted}> × {item.qty}</small>
            </span>
            <span>{formatTaka(item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <div className={styles.totals}>
        <div><span>সাবটোটাল</span><span>{formatTaka(card.subtotal)}</span></div>
        <div><span>ডেলিভারি চার্জ</span><span>{formatTaka(card.deliveryCharge)}</span></div>
        <div className={styles.grandTotal}><span>মোট</span><span>{formatTaka(card.total)}</span></div>
      </div>
      <div className={styles.muted}>পেমেন্ট: Cash on Delivery</div>
      {card.address && <div className={styles.muted}>ঠিকানা: {card.address}</div>}
      {resolved || expired ? (
        <div className={styles.muted}>এই সারাংশটির সময় শেষ বা আর সক্রিয় নেই। নতুন করে অর্ডার করতে চাইলে বলুন।</div>
      ) : (
        <div className={styles.productActions}>
          <button type="button" className={styles.primaryButton} disabled={busy} onClick={() => onConfirm(card)}>
            অর্ডার কনফার্ম করুন
          </button>
          <button type="button" className={styles.secondaryButton} disabled={busy} onClick={() => onDismiss(card)}>
            বাতিল
          </button>
        </div>
      )}
    </div>
  );
}

export default function ChatCards({ cards, resolvedTokens, busy, now, onAddToCart, onConfirm, onDismiss }: Props) {
  const products = cards.filter((c): c is ChatProductCard => c.type === "product");
  const orders = cards.filter((c): c is ChatOrderSummaryCard => c.type === "order_summary");
  return (
    <div className={styles.cards}>
      {products.length > 0 && (
        <div className={styles.productGrid}>
          {products.map((card) => (
            <ProductCardView key={card.id} card={card} busy={busy} onAddToCart={onAddToCart} />
          ))}
        </div>
      )}
      {orders.map((card) => (
        <OrderSummaryView
          key={card.confirmationToken}
          card={card}
          resolved={resolvedTokens.includes(card.confirmationToken)}
          expired={Date.parse(card.expiresAt) <= now}
          busy={busy}
          onConfirm={onConfirm}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}
