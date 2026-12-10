import assert from "node:assert/strict";
import {
  buildProofPath,
  buildWhatsAppPaymentMessage,
  buildWhatsAppUrl,
  formatIban,
  formatPaymentAmount,
  isOpenPaymentRequest,
  journeyProgress,
  mapCheckoutConfig,
  mapPaymentRequest,
  paymentErrorMessage,
  paymentStatusLabel,
  termLabel,
  tierDisplayName,
  validateProofFile,
} from "./manual-payments";
import { stripeAdapter } from "./stripe-adapter";

// Labels
assert.equal(tierDisplayName("essential"), "PLUS");
assert.equal(tierDisplayName("premium"), "PRO");
assert.equal(tierDisplayName("vip"), "VIP");
assert.equal(termLabel(1), "شهر واحد");
assert.equal(termLabel(6), "6 أشهر");
assert.equal(formatPaymentAmount(147), "$147");
assert.equal(formatPaymentAmount("87.50"), "$87.50");
assert.equal(formatPaymentAmount(300, "MAD"), "300 MAD");

// Every client-visible status from the brief has an Arabic label
for (const [status, label] of [
  ["awaiting_payment", "في انتظار الدفع"],
  ["under_review", "في انتظار المراجعة"],
  ["confirmed", "تم تأكيد الدفع"],
  ["activated", "تم تفعيل العضوية"],
  ["rejected", "تم رفض الطلب"],
  ["cancelled", "تم إلغاء الطلب"],
] as const) {
  assert.equal(paymentStatusLabel(status), label);
}
assert.equal(journeyProgress("awaiting_payment"), 0);
assert.equal(journeyProgress("activated"), 3);
assert.equal(journeyProgress("rejected"), -1);
assert.equal(isOpenPaymentRequest({ displayStatus: "under_review" }), true);
assert.equal(isOpenPaymentRequest({ displayStatus: "activated" }), false);

// WhatsApp message (owner wording 2026-12-10) carries plan, term, amount and reference
const msg = buildWhatsAppPaymentMessage({
  name: "سارة",
  tier: "premium",
  termMonths: 3,
  amount: 147,
  reference: "MF-261208-AB12C",
});
for (const part of ["MAAKFIT PRO", "3 أشهر", "$147", "MF-261208-AB12C", "أرغب في إتمام عملية الدفع"]) assert.ok(msg.includes(part), part);
assert.ok(buildWhatsAppPaymentMessage({ template: "{name}", name: "سارة", tier: "premium", termMonths: 3, amount: 1, reference: "R" }) === "سارة");
assert.equal(
  buildWhatsAppPaymentMessage({ template: "{reference} / {unknown}", tier: "vip", termMonths: 6, amount: 1, reference: "R" }),
  "R / {unknown}",
);
assert.equal(buildWhatsAppUrl("+212 600-000000", "hi"), "https://wa.me/212600000000?text=hi");
assert.equal(buildWhatsAppUrl("", "hi"), null);
assert.equal(buildWhatsAppUrl("123", "hi"), null);

// Bank details helpers
assert.equal(formatIban("MA64011519000001205000534921"), "MA64 0115 1900 0001 2050 0053 4921");

// Proof upload: path layout must match the server check <uid>/payments/<payment>/<file>
assert.equal(buildProofPath("u1", "p1", "image/png", 5), "u1/payments/p1/5.png");
assert.equal(validateProofFile({ type: "image/jpeg", size: 1000 }), null);
assert.ok(validateProofFile({ type: "text/html", size: 10 }));
assert.ok(validateProofFile({ type: "application/pdf", size: 20 * 1024 * 1024 }));

// Server error codes map to Arabic copy; Arabic messages pass through; unknown → generic
assert.equal(paymentErrorMessage({ message: "request_under_review" }).includes("قيد المراجعة"), true);
assert.equal(paymentErrorMessage(new Error("الصيغة غير مدعومة")), "الصيغة غير مدعومة");
assert.equal(paymentErrorMessage({ message: "boom" }), "حدث خطأ غير متوقع. حاول مرة أخرى.");

// Mapping RPC payloads
const req = mapPaymentRequest({
  id: "x",
  reference_code: "MF-1",
  tier: "essential",
  term_months: 1,
  amount: "39.00",
  currency: "USD",
  method_key: "whatsapp",
  status: "pending",
  display_status: "awaiting_payment",
  created_at: "2026-12-08T00:00:00Z",
});
assert.equal(req.amount, 39);
assert.equal(req.termMonths, 1);
assert.equal(req.hasProof, false);

const cfg = mapCheckoutConfig({
  accepting_payments: true,
  methods: [
    { key: "whatsapp", kind: "manual", label_ar: "واتساب", status: "available", sort_order: 20 },
    { key: "bank_transfer", kind: "manual", label_ar: "تحويل", status: "available", sort_order: 10 },
    { key: "visa", kind: "provider", label_ar: "Visa", status: "coming_soon", sort_order: 30 },
  ],
  bank_accounts: [],
});
assert.deepEqual(
  cfg.methods.map((m) => m.key),
  ["bank_transfer", "whatsapp", "visa"],
);
assert.ok(cfg.comingSoonNote.includes("Apple Pay"));
assert.equal(mapCheckoutConfig(null).acceptingPayments, false);

// Stripe stays behind the adapter until a server endpoint exists
assert.equal(stripeAdapter.getConfiguration().bindingReady, false);
const opened = await stripeAdapter.openCheckout({ provider: "stripe", bindingStatus: "PROVIDER_BINDING_PENDING", customData: {} });
assert.equal(opened.ok, false);

console.log("manual-payments.test.ts: PASS");
