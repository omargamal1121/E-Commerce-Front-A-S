import React, { useEffect, useState, useContext } from "react";
import { useSearchParams, useNavigate, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { getGuestOrderByNumber } from "../services/guestCheckoutService";
import { ShopContext } from "../context/ShopContext";
import ProductImage from "../components/common/ProductImage";

/* ─── animation variants ────────────────────────────────────────────────── */
const fadeUp = { hidden: { opacity: 0, y: 40 }, visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut" } } };
const stagger = { visible: { transition: { staggerChildren: 0.12 } } };
const itemFade = { hidden: { opacity: 0, y: 20 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } };

/* ── tick SVG drawn with a stroke animation ─────────────────────────────── */
const CheckCircle = () => (
  <svg viewBox="0 0 100 100" className="w-24 h-24" fill="none">
    <motion.circle
      cx="50" cy="50" r="45"
      stroke="#16a34a" strokeWidth="5"
      initial={{ pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: 1 }}
      transition={{ duration: 0.7, ease: "easeOut" }}
    />
    <motion.path
      d="M28 52 L43 67 L72 36"
      stroke="#16a34a" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"
      initial={{ pathLength: 0 }}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.55, ease: "easeOut", delay: 0.5 }}
    />
  </svg>
);

/* ════════════════════════════════════════════════════════════════════════════
   GuestOrderSuccess
   ════════════════════════════════════════════════════════════════════════════ */
const GuestOrderSuccess = () => {
  const { currency = "EGP " } = useContext(ShopContext) || {};
  const { orderNumber: orderNumberParam } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [orderData, setOrderData] = useState(null);
  const [loading, setLoading] = useState(true);
  const orderNumber =
    searchParams.get("orderNumber") ||
    orderNumberParam ||
    localStorage.getItem("pendingGuestOrderNumber");
  const paymentFailed = searchParams.get("paymentFailed") === "1";
  const isCodParam = searchParams.get("cod") === "1";

  // Check if order is Cash On Delivery
  const latestPay = Array.isArray(orderData?.payment) ? orderData.payment[0] : orderData?.payment;
  const paymentMethodText = String(
    latestPay?.paymentMethod ||
    orderData?.paymentMethod ||
    orderData?.paymentMethodName ||
    ""
  ).toLowerCase();
  const isCOD = isCodParam || paymentMethodText.includes("cash") || paymentMethodText.includes("cod") || orderData?.paymentMethodId === 1;

  useEffect(() => {
    const fetchOrderDetails = async () => {
      if (!orderNumber) {
        setLoading(false);
        return;
      }

      try {
        const result = await getGuestOrderByNumber(orderNumber);
        if (result.success) {
          setOrderData(result.data);
        }
      } catch (error) {
        console.error('Error fetching guest order:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchOrderDetails();
  }, [orderNumber]);

  if (loading) {
    return (
      <div className="pt-32 sm:pt-36 min-h-[80vh] flex items-center justify-center px-4 py-16 bg-[var(--bg)] text-[var(--text)]">
        <div className="animate-spin h-12 w-12 border-b-2 border-[var(--brand)]"></div>
      </div>
    );
  }

  return (
    <div className="pt-32 sm:pt-36 min-h-[80vh] flex items-center justify-center px-4 py-16 bg-[var(--bg)] text-[var(--text)]">
      <motion.div
        initial="hidden"
        animate="visible"
        variants={stagger}
        className="w-full max-w-2xl text-center"
      >
        {/* ── animated check ── */}
        <motion.div variants={itemFade} className="flex justify-center mb-6">
          <CheckCircle />
        </motion.div>

        {/* ── headline ── */}
        <motion.h1
          variants={itemFade}
          className="text-3xl sm:text-4xl font-bold text-[var(--text)] mb-2"
        >
          Order Confirmed!
        </motion.h1>

        <motion.p variants={itemFade} className="text-[var(--text-muted)] text-sm sm:text-base mb-4">
          Thank you for your purchase. We'll start preparing your order right away. Our team will contact you shortly regarding your order.
        </motion.p>

        {isCOD && (
          <motion.div
            variants={itemFade}
            className="mb-8 inline-flex items-center gap-3 px-5 py-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-[var(--text)] text-sm font-semibold shadow-sm text-left max-w-lg mx-auto"
          >
            <span className="text-2xl">💵</span>
            <div>
              <p className="font-bold text-amber-600 dark:text-amber-400">Cash on Delivery (الدفع عند الاستلام)</p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Payment will be collected in cash upon arrival of your order.</p>
            </div>
          </motion.div>
        )}

        {paymentFailed && !isCOD && (
          <motion.p variants={itemFade} className="text-red-500 text-sm sm:text-base mb-6">
            Payment could not be initiated. Your order is confirmed, but please contact support to complete payment if needed.
          </motion.p>
        )}

        {/* ── order number & snapshot receipt card ── */}
        {orderNumber && (
          <motion.div
            variants={itemFade}
            className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-6 sm:p-8 mb-8 text-left shadow-sm text-[var(--text)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-5 mb-5">
              <div>
                <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-widest mb-1">
                  Order Number
                </p>
                <p className="text-xl sm:text-2xl font-black text-[var(--text)] font-mono tracking-wide break-all">
                  #{orderNumber}
                </p>
              </div>
              {orderData?.statusDisplay && (
                <span className="text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  {orderData.statusDisplay}
                </span>
              )}
            </div>

            {/* Order Items with Snapshot data */}
            {orderData?.items && orderData.items.length > 0 && (
              <div className="mb-6">
                <p className="text-xs font-black uppercase tracking-widest text-[var(--text-muted)] mb-3">
                  Purchased Items ({orderData.items.length})
                </p>
                <div className="space-y-3">
                  {orderData.items.map((item, idx) => {
                    const isAvailable = (item.isProductAvailable === undefined || item.isProductAvailable) && 
                                        (item.isVariantAvailable === undefined || item.isVariantAvailable);
                    const itemImage = item.imageUrl || item.product?.mainImageUrl || '/api/placeholder/150/150';
                    const itemName = item.productName || item.product?.name || "Order Item";
                    const itemColor = item.color || item.product?.productVariantForCartDto?.color;
                    const itemSize = item.size || item.product?.productVariantForCartDto?.size;

                    return (
                      <div key={item.id || idx} className="flex gap-4 p-3 bg-[var(--bg)] rounded-2xl border border-[var(--border)] shadow-sm items-center">
                        <div className="relative w-16 h-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                          <ProductImage
                            src={itemImage}
                            alt={itemName}
                            width={100}
                            height={100}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-bold text-sm text-[var(--text)] truncate">{itemName}</h4>
                            {!isAvailable && (
                              <span className="text-[9px] font-bold text-red-500 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full whitespace-nowrap">
                                No longer available
                              </span>
                            )}
                          </div>
                          {(itemSize || itemColor) && (
                            <p className="text-xs text-[var(--text-muted)] mt-0.5">
                              {[itemSize && `Size: ${itemSize}`, itemColor && `Color: ${itemColor}`].filter(Boolean).join(' • ')}
                            </p>
                          )}
                          <div className="flex justify-between items-center mt-1 text-xs">
                            <span className="text-[var(--text-muted)] font-medium">Qty: {item.quantity} × {currency}{item.unitPrice}</span>
                            <span className="font-black text-[var(--text)]">{currency}{item.totalPrice}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Latest Payment info & Bill Breakdown */}
            {orderData && (
              <div className="bg-[var(--bg)] rounded-2xl p-4 border border-[var(--border)] space-y-2 text-xs">
                {(() => {
                  const latestPay = Array.isArray(orderData.payment) ? orderData.payment[0] : orderData.payment;
                  if (!latestPay && !isCOD) return null;
                  const methodName = isCOD ? "Cash on Delivery" : (latestPay?.paymentMethod || 'Online');
                  const statusText = isCOD ? "Pay on Delivery" : (latestPay?.status || 'Pending');
                  return (
                    <div className="flex justify-between items-center pb-2 border-b border-[var(--border)]">
                      <span className="text-[var(--text-muted)] font-medium">Payment ({methodName})</span>
                      <span className={`font-bold uppercase tracking-wider text-[10px] px-2.5 py-0.5 rounded-full ${
                        isCOD ? "bg-amber-500/15 text-amber-500 border border-amber-500/30" : "bg-[var(--surface)] text-[var(--text)] border border-[var(--border)]"
                      }`}>
                        {statusText}
                      </span>
                    </div>
                  );
                })()}
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>Subtotal</span>
                  <span>{currency}{orderData.subtotal}</span>
                </div>
                {orderData.shippingCost > 0 && (
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>Shipping</span>
                    <span>{currency}{orderData.shippingCost}</span>
                  </div>
                )}
                {orderData.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-500 font-semibold">
                    <span>Discount</span>
                    <span>-{currency}{orderData.discountAmount}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black text-[var(--text)] pt-2 border-t border-[var(--border)]">
                  <span>Total</span>
                  <span>{currency}{orderData.total}</span>
                </div>
              </div>
            )}

            <p className="text-xs text-[var(--text-muted)] text-center mt-4">
              Save your order number for reference and tracking.
            </p>
          </motion.div>
        )}

        {/* ── what happens next ── */}
        <motion.div
          variants={itemFade}
          className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-10 text-left"
        >
          {[
            { icon: "📦", title: "Processing", desc: "We're preparing your items for dispatch." },
            { icon: "🚚", title: "Shipping", desc: "You'll receive a delivery update via phone." },
            { icon: "🏠", title: "Delivery", desc: "Your order arrives at your doorstep." },
          ].map((step) => (
            <div
              key={step.title}
              className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-4 flex flex-col gap-2 shadow-sm"
            >
              <span className="text-2xl">{step.icon}</span>
              <p className="text-sm font-semibold text-[var(--text)]">{step.title}</p>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </motion.div>

        {/* ── CTAs ── */}
        <motion.div variants={itemFade} className="flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={() => navigate("/")}
            className="px-8 py-3 bg-[var(--brand)] text-white rounded-xl font-semibold hover:opacity-90 transition-opacity shadow-lg"
          >
            Continue Shopping
          </button>
          <button
            onClick={() => navigate("/login")}
            className="px-8 py-3 bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] rounded-xl font-semibold hover:bg-[var(--surface-raised)] transition-colors"
          >
            Create an Account
          </button>
        </motion.div>

        <motion.p variants={itemFade} className="text-xs text-[var(--text-muted)] mt-8">
          Create an account to track your orders, view history, and enjoy a faster checkout next time.
        </motion.p>
      </motion.div>
    </div>
  );
};

export default GuestOrderSuccess;
