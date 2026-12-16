"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCheckoutSession } from "@/lib/useCheckoutSession";
import { createOrder, saveIncompleteOrder } from "@/services/orderService";
import {
  getPixelClickData,
  trackAddToCart,
  trackInitiateCheckout,
  trackPurchase,
  trackViewContent,
  type TrackItem,
} from "@/lib/pixel";
import type { CreateOrderPayload } from "@/types/api";

/** One size/colour choice of a product, e.g. size 40. */
export interface LandingOrderVariant {
  id: string;
  /** Stock variation this choice sells; absent for products without variants. */
  variationId?: number;
  /** Full label stored with the order, e.g. "সাইজ: 40". */
  variant?: string;
  /** Short text on the size button, e.g. "40". */
  chip: string;
  price: number;
  originalPrice: number;
  image: string;
  inStock: boolean;
}

/** One product on the page. The customer picks a variant inside its tile. */
export interface LandingOrderOption {
  /** Unique per tile. */
  id: string;
  productId: string | number;
  name: string;
  image: string;
  freeShipping?: boolean;
  /** Price of the default variant. */
  price: number;
  originalPrice: number;
  /** Always at least one entry. */
  variants: LandingOrderVariant[];
}

/** A line in the order: the product plus the chosen variant. */
interface SelectedProduct {
  groupId: string;
  productId: string | number;
  name: string;
  image: string;
  price: number;
  originalPrice: number;
  freeShipping?: boolean;
  variationId?: number;
  variant?: string;
  qty: number;
}

interface LandingOrderFormProps {
  landingId: number;
  title: string;
  options: LandingOrderOption[];
  phone: string;
  deliveryInside: number;
  deliveryOutside: number;
  orderTitle: string;
  ctaText: string;
  orderForm?: Record<string, unknown>;
}

const formatMoney = (value: number) => value.toLocaleString("en-US");
const textValue = (
  source: Record<string, unknown> | undefined,
  key: string,
  fallback: string,
) => String(source?.[key] || fallback);

const defaultVariant = (option: LandingOrderOption) =>
  option.variants.find((variant) => variant.inStock) ?? option.variants[0];

function offerOf(
  option: LandingOrderOption,
  variant: LandingOrderVariant,
): Omit<SelectedProduct, "qty"> {
  return {
    groupId: option.id,
    productId: option.productId,
    name: option.name,
    image: variant.image || option.image,
    price: variant.price,
    originalPrice: variant.originalPrice,
    freeShipping: option.freeShipping,
    variationId: variant.variationId,
    variant: variant.variant,
  };
}

function imageSrc(value?: string) {
  const src = String(value || "").trim();
  if (!src) return "/placeholder.jpg";
  if (/^(https?:|data:|blob:)/i.test(src) || src.startsWith("/")) return src;
  return `/images/${src.replace(/^images\//, "")}`;
}

const normalizePhone = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("8801") && digits.length === 13)
    return `0${digits.slice(3)}`;
  if (digits.startsWith("01") && digits.length === 11) return digits;
  return "";
};

const LANDING_DEVICE_ID_KEY = "tokjhal_landing_device_id";

function getLandingDeviceId() {
  if (typeof window === "undefined") return "";
  const existing = window.localStorage.getItem(LANDING_DEVICE_ID_KEY);
  if (existing) return existing;

  const generated =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  window.localStorage.setItem(LANDING_DEVICE_ID_KEY, generated);
  return generated;
}

export default function LandingOrderForm({
  landingId,
  title,
  options,
  phone,
  deliveryInside,
  deliveryOutside,
  orderTitle,
  ctaText,
  orderForm,
}: LandingOrderFormProps) {
  // Size the customer picked per product (option id -> variant id).
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<SelectedProduct[]>(() =>
    options[0]
      ? [{ ...offerOf(options[0], defaultVariant(options[0])), qty: 1 }]
      : [],
  );
  const variantOf = (option: LandingOrderOption) =>
    option.variants.find((variant) => variant.id === picked[option.id]) ??
    defaultVariant(option);
  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    address: "",
    note: "",
  });
  const [shipping, setShipping] = useState<"inside" | "outside">("inside");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [draftId, setDraftId] = useState<number | undefined>();
  const [deviceId, setDeviceId] = useState("");
  const checkout = useCheckoutSession();
  const router = useRouter();

  // Matches the server: delivery is free only when every selected product ships free.
  const allFreeShipping =
    selected.length > 0 && selected.every((item) => item.freeShipping);
  const deliveryCharge = allFreeShipping
    ? 0
    : shipping === "inside"
      ? deliveryInside
      : deliveryOutside;
  const subtotal = useMemo(
    () => selected.reduce((sum, item) => sum + item.price * item.qty, 0),
    [selected],
  );
  const total = subtotal + deliveryCharge;
  useEffect(() => {
    setDeviceId(getLandingDeviceId());
  }, []);

  // Landing offers are tracked under their linked product with the offer price.
  const trackItem = (
    item: Pick<SelectedProduct, "productId" | "name" | "price">,
    quantity: number,
  ): TrackItem => ({
    id: item.productId || landingId,
    name: item.name,
    price: item.price,
    quantity,
  });
  const viewTracked = useRef(false);
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (viewTracked.current || !options[0]) return;
    viewTracked.current = true;
    trackViewContent(trackItem(options[0], 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options]);

  // Fires the first time the visitor starts filling in the order form.
  const trackCheckoutOnce = () => {
    if (checkoutTracked.current || !selected.length) return;
    checkoutTracked.current = true;
    trackInitiateCheckout(selected.map((item) => trackItem(item, item.qty)));
  };
  const labels = {
    productSelectTitle: textValue(
      orderForm,
      "productSelectTitle",
      "আপনার প্রোডাক্টটি সিলেক্ট করুন",
    ),
    billingTitle: textValue(orderForm, "billingTitle", "Billing details"),
    nameLabel: textValue(orderForm, "nameLabel", "আপনার নাম *"),
    phoneLabel: textValue(orderForm, "phoneLabel", "আপনার ফোন নাম্বার *"),
    addressLabel: textValue(orderForm, "addressLabel", "আপনার ঠিকানা *"),
    noteLabel: textValue(orderForm, "noteLabel", "Order Notes (optional)"),
    notePlaceholder: textValue(
      orderForm,
      "notePlaceholder",
      "অর্ডার এবং কলার সম্পর্কে কিছু বলার থাকলে এখানে লিখুন",
    ),
    summaryTitle: textValue(orderForm, "summaryTitle", "Your order"),
    insideDhakaLabel: textValue(orderForm, "insideDhakaLabel", "ঢাকার ভিতরে"),
    outsideDhakaLabel: textValue(orderForm, "outsideDhakaLabel", "ঢাকার বাইরে"),
    subtotalLabel: textValue(orderForm, "subtotalLabel", "Subtotal"),
    totalLabel: textValue(orderForm, "totalLabel", "Total"),
    codTitle: textValue(
      orderForm,
      "codTitle",
      "🎁 পণ্য হাতে পেয়ে মূল্য পরিশোধ করুন ✅",
    ),
    codDescription: textValue(
      orderForm,
      "codDescription",
      "ডেলিভারি ম্যানের কাছে টাকা দিয়ে পার্সেল রিসিভ করে নিবেন। সাধারণত ১-২ দিন সময় লাগতে পারে।",
    ),
    requiredError: textValue(
      orderForm,
      "requiredError",
      "আপনার নাম, সঠিক ফোন নম্বর এবং ঠিকানা দিন।",
    ),
    productRequiredError: textValue(
      orderForm,
      "productRequiredError",
      "অর্ডারের জন্য অন্তত একটি প্রোডাক্ট সিলেক্ট করুন।",
    ),
    successMessage: textValue(
      orderForm,
      "successMessage",
      "আপনার অর্ডারটি নেওয়া হয়েছে।",
    ),
  };

  function toggleOption(option: LandingOrderOption) {
    const variant = variantOf(option);
    if (!selected.some((item) => item.groupId === option.id))
      trackAddToCart(trackItem(offerOf(option, variant), 1));
    setSelected((current) => {
      if (current.some((item) => item.groupId === option.id)) {
        const next = current.filter((item) => item.groupId !== option.id);
        return next.length ? next : current;
      }
      return [...current, { ...offerOf(option, variant), qty: 1 }];
    });
  }

  // Picking a size selects the product, and swaps the size of a line already in the order.
  function pickVariant(
    option: LandingOrderOption,
    variant: LandingOrderVariant,
  ) {
    setPicked((current) => ({ ...current, [option.id]: variant.id }));
    if (!selected.some((item) => item.groupId === option.id))
      trackAddToCart(trackItem(offerOf(option, variant), 1));
    setSelected((current) => {
      if (!current.some((item) => item.groupId === option.id))
        return [...current, { ...offerOf(option, variant), qty: 1 }];
      return current.map((item) =>
        item.groupId === option.id
          ? { ...offerOf(option, variant), qty: item.qty }
          : item,
      );
    });
  }

  function changeQty(groupId: string, delta: number) {
    const item = selected.find((entry) => entry.groupId === groupId);
    if (item && delta > 0) trackAddToCart(trackItem(item, delta));
    setSelected((current) =>
      current.map((item) =>
        item.groupId === groupId
          ? { ...item, qty: Math.max(1, item.qty + delta) }
          : item,
      ),
    );
  }

  async function saveDraft(nextCustomer = customer) {
    const normalizedPhone = normalizePhone(nextCustomer.phone);
    if (!normalizedPhone || checkout.submitting.current) return;
    try {
      const draft = await saveIncompleteOrder(
        buildPayload("incomplete", normalizedPhone, nextCustomer),
      );
      setDraftId(draft.Id);
    } catch {
      // Draft capture is best-effort; final order still shows the user-facing error.
    }
  }

  useEffect(() => {
    const normalizedPhone = normalizePhone(customer.phone);
    if (!normalizedPhone || success) return undefined;

    const timer = window.setTimeout(() => {
      void saveDraft(customer);
    }, 700);

    return () => window.clearTimeout(timer);
  }, [
    customer.name,
    customer.phone,
    customer.address,
    customer.note,
    shipping,
    selected,
    success,
  ]);

  function buildPayload(
    status: "pending" | "incomplete",
    normalizedPhone: string,
    customerData = customer,
  ): CreateOrderPayload {
    return {
      checkoutKey: checkout.getKey(normalizedPhone),
      ...(draftId ? { incompleteOrderId: draftId } : {}),
      deviceId,
      source: "Landing Page",
      orderSource: "Landing Page",
      customerName: customerData.name.trim() || "Landing Customer",
      customerPhone: normalizedPhone,
      customerAddress: customerData.address.trim(),
      customerDistrict: shipping,
      paymentMethod: "cod",
      items: selected.map((item) => ({
        id: Number(item.productId || landingId) || landingId,
        name: item.name,
        image: item.image,
        price: item.price,
        qty: item.qty,
        ...(item.variationId ? { variantId: item.variationId } : {}),
        ...(item.variant ? { variant: item.variant } : {}),
      })),
      subtotal,
      deliveryCharge,
      discount: 0,
      couponCode: null,
      advance: 0,
      total,
      tracking: {
        ...getPixelClickData(),
        source: "Landing Page",
        landingPageId: landingId,
        landingPage: title,
        status,
        shipping,
        note: customerData.note.trim(),
      },
    };
  }

  async function placeOrder() {
    if (checkout.submitting.current) return;
    setError("");
    setSuccess("");
    const normalizedPhone = normalizePhone(customer.phone);
    if (!customer.name.trim() || !customer.address.trim() || !normalizedPhone) {
      setError(labels.requiredError);
      return;
    }
    if (!selected.length) {
      setError(labels.productRequiredError);
      return;
    }

    trackCheckoutOnce();
    checkout.submitting.current = true;
    setSaving(true);
    try {
      const order = await createOrder(buildPayload("pending", normalizedPhone));
      trackPurchase(order.purchaseTracking);
      // invoiceId is the display number (CTP-xxxx); orderId is the raw stored value.
      const invoiceId = order.invoiceId || order.orderId || String(order.Id);
      // Same hand-off as the cart checkout, so /order-success and re-confirm work alike.
      window.localStorage.setItem(
        "kafela_pending_reconfirm_order",
        JSON.stringify({
          orderId: order.Id,
          invoiceId,
          phone: normalizedPhone,
          name: customer.name.trim(),
          total,
        }),
      );
      setSuccess(`${labels.successMessage} Order ID: ${invoiceId}`);
      setCustomer({ name: "", phone: "", address: "", note: "" });
      setDraftId(undefined);
      checkout.complete();
      router.push(`/order-success?invoiceId=${encodeURIComponent(invoiceId)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order create failed.");
    } finally {
      checkout.submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <section
      id="order-now"
      className="bg-slate-100 px-4 py-20"
      onFocusCapture={trackCheckoutOnce}
    >
      <div className="mx-auto max-w-5xl rounded-md border-2 border-[#F15A24] bg-white p-6 shadow-sm md:p-8">
        <h2 className="text-center text-3xl font-black leading-tight text-slate-800 md:text-4xl">
          {orderTitle}
        </h2>

        <div className="mt-8">
          <h3 className="mb-3 text-sm font-black text-[#B83C12]">
            {labels.productSelectTitle}
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {options.map((option) => {
              const item = selected.find(
                (entry) => entry.groupId === option.id,
              );
              const variant = variantOf(option);
              // "সাইজ" from "সাইজ: 40"; used as the caption above the size buttons.
              const sizeCaption = option.variants[0]?.variant
                ?.split(":")[0]
                ?.trim();
              return (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleOption(option)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggleOption(option);
                    }
                  }}
                  key={option.id}
                  className={`grid grid-cols-[22px_64px_1fr] gap-3 rounded-md border p-3 text-left transition ${
                    item
                      ? "border-orange-400 bg-orange-50/30"
                      : "border-slate-200 bg-white hover:border-orange-300"
                  }`}
                >
                  <span
                    className={`mt-5 h-4 w-4 rounded-full border ${
                      item
                        ? "border-orange-600 bg-orange-600"
                        : "border-slate-300"
                    }`}
                  />
                  <img
                    src={imageSrc(variant.image || option.image)}
                    alt={option.name}
                    className="h-16 w-16 rounded object-cover"
                  />
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-black text-slate-800">
                      {option.name}
                    </p>
                    {option.variants.length > 1 ? (
                      <div className="mt-2">
                        {sizeCaption ? (
                          <p className="text-xs font-bold text-[#B83C12]">
                            {sizeCaption}
                          </p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {option.variants.map((choice) => {
                            const active = choice.id === variant.id;
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                disabled={!choice.inStock}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  pickVariant(option, choice);
                                }}
                                className={`min-w-[2.5rem] rounded border px-2 py-1 text-sm font-bold transition disabled:cursor-not-allowed disabled:line-through disabled:opacity-40 ${
                                  active
                                    ? "border-orange-600 bg-orange-600 text-white"
                                    : "border-slate-300 bg-white text-slate-700 hover:border-orange-400"
                                }`}
                              >
                                {choice.chip}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : variant.variant ? (
                      <p className="mt-0.5 text-xs font-bold text-[#B83C12]">
                        {variant.variant}
                      </p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      {item ? (
                        <span className="inline-flex overflow-hidden rounded border border-gray-300 bg-white">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              changeQty(option.id, -1);
                            }}
                            className="px-3 py-1"
                          >
                            -
                          </button>
                          <span className="border-x border-gray-300 px-4 py-1">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              changeQty(option.id, 1);
                            }}
                            className="px-3 py-1"
                          >
                            +
                          </button>
                        </span>
                      ) : null}
                      {variant.originalPrice > variant.price ? (
                        <span className="text-sm text-gray-400 line-through">
                          {formatMoney(variant.originalPrice)}৳
                        </span>
                      ) : null}
                      <span className="text-sm font-bold text-neutral-800">
                        {formatMoney(variant.price)}৳
                      </span>
                      {option.freeShipping ? (
                        <span className="rounded bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-700">
                          ফ্রি ডেলিভারি
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-8 grid gap-8 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <h3 className="mb-4 text-base font-black text-red-600">
              আপনার নাম,মোবাইল নাম্বার এবং ঠিকানা লিখে সাবমিট করুন
            </h3>
            <LandingInput
              label={labels.nameLabel}
              value={customer.name}
              onChange={(name) => setCustomer((prev) => ({ ...prev, name }))}
            />
            <LandingInput
              label={labels.phoneLabel}
              value={customer.phone}
              onChange={(nextPhone) =>
                setCustomer((prev) => ({ ...prev, phone: nextPhone }))
              }
              inputMode="tel"
            />
            <LandingInput
              label={labels.addressLabel}
              value={customer.address}
              onChange={(address) =>
                setCustomer((prev) => ({ ...prev, address }))
              }
            />
            <label className="mt-4 block text-sm font-bold text-neutral-700">
              {labels.noteLabel}
              <textarea
                value={customer.note}
                onChange={(event) =>
                  setCustomer((prev) => ({ ...prev, note: event.target.value }))
                }
                placeholder={labels.notePlaceholder}
                className="mt-2 min-h-24 w-full rounded border border-slate-300 px-3 py-2 outline-none focus:border-orange-500"
              />
            </label>

            <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded border border-slate-200">
              <button
                type="button"
                onClick={() => setShipping("inside")}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-bold"
              >
                <span>
                  <span
                    className={
                      shipping === "inside"
                        ? "text-orange-600"
                        : "text-slate-300"
                    }
                  >
                    ●
                  </span>{" "}
                  {labels.insideDhakaLabel}{" "}
                  {allFreeShipping
                    ? "ফ্রি ডেলিভারি"
                    : `${formatMoney(deliveryInside)} টাকা`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShipping("outside")}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-bold"
              >
                <span>
                  <span
                    className={
                      shipping === "outside"
                        ? "text-orange-600"
                        : "text-slate-300"
                    }
                  >
                    ●
                  </span>{" "}
                  {labels.outsideDhakaLabel}{" "}
                  {allFreeShipping
                    ? "ফ্রি ডেলিভারি"
                    : `${formatMoney(deliveryOutside)} টাকা`}
                </span>
              </button>
            </div>

            {error ? (
              <p className="mt-4 rounded bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
                {error}
              </p>
            ) : null}
            {success ? (
              <p className="mt-4 rounded bg-green-50 px-4 py-3 text-sm font-bold text-green-700">
                {success}
              </p>
            ) : null}

            <button
              type="button"
              onClick={placeOrder}
              disabled={saving}
              className="mt-6 w-full rounded bg-[#F15A24] px-5 py-4 text-lg font-black text-white transition hover:bg-[#D9461A] disabled:opacity-60"
            >
              🔒 {saving ? "Place Order..." : ctaText}
            </button>
          </div>

          <aside>
            <div className="overflow-hidden rounded border border-slate-200 bg-white">
              <div className="grid grid-cols-[1fr_92px_88px] bg-slate-100 px-3 py-4 text-base font-black text-slate-900">
                <span>Product</span>
                <span className="text-center">Amount</span>
                <span className="text-right">Price</span>
              </div>
              {selected.map((item) => (
                <div
                  key={item.groupId}
                  className="grid grid-cols-[1fr_92px_88px] items-center gap-2 bg-slate-200/80 p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={imageSrc(item.image)}
                      alt={item.name}
                      className="h-12 w-12 rounded object-cover"
                    />
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-bold">
                        {item.name}
                      </p>
                      {item.variant ? (
                        <p className="text-xs font-bold text-[#B83C12]">
                          {item.variant}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <span className="mx-auto rounded border border-slate-600 px-3 py-1 text-sm font-black">
                    {item.qty} x
                  </span>
                  <strong className="text-right">
                    {formatMoney(item.price * item.qty)}৳
                  </strong>
                </div>
              ))}
              <SummaryRow label={labels.subtotalLabel} value={subtotal} />
              <SummaryRow
                label="Delivery Charge"
                value={deliveryCharge}
                text={allFreeShipping ? "ফ্রি" : undefined}
              />
              <SummaryRow label={labels.totalLabel} value={total} strong />
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}

function LandingInput({
  label,
  value,
  onChange,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputMode?: "tel";
}) {
  return (
    <label className="mb-4 block text-sm font-bold text-neutral-700">
      {label}
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        inputMode={inputMode}
        className="mt-2 h-11 w-full rounded border border-gray-300 px-3 outline-none focus:border-orange-500"
      />
    </label>
  );
}

function SummaryRow({
  label,
  value,
  text,
  strong,
}: {
  label: string;
  value: number;
  text?: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between p-3 ${strong ? "text-lg font-black" : "text-sm font-bold"}`}
    >
      <span>{label}</span>
      <span>{text ?? `${formatMoney(value)}৳`}</span>
    </div>
  );
}
