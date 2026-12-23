import React, { useState, useEffect, useContext } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShopContext } from '../context/ShopContext';
import Title from '../components/Title';
import axios from 'axios';
import { toast } from 'react-toastify';
import { getGuestToken } from '../utils/guestSession';

const isCOD = (method) => {
    if (!method) return false;
    if (method.id === 1) return true;
    const name = String(method.name || method.paymentMethod || "").toLowerCase().replace(/[\s_-]/g, "");
    return name.includes("cash") || name.includes("cod");
};

const Payment = () => {
    const { orderNumber } = useParams();
    const { backendUrl, token, currency } = useContext(ShopContext);
    const navigate = useNavigate();
    const guestToken = getGuestToken();
    const buildAuthHeaders = (additionalHeaders = {}) => {
        const headers = { "Content-Type": "application/json", ...additionalHeaders };
        if (token) return { ...headers, Authorization: `Bearer ${token}` };
        if (guestToken) return { ...headers, "X-Guest-Token": guestToken };
        return headers;
    };

    const [orderData, setOrderData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [paymentNotes, setPaymentNotes] = useState("");
    const [processingPayment, setProcessingPayment] = useState(false);
    const [isExpiredError, setIsExpiredError] = useState(false);

    useEffect(() => {
        if (!token && !guestToken) {
            navigate('/login', { replace: true });
        }
    }, [token, guestToken, navigate]);

    // Fetch order details
    const fetchOrderDetails = async () => {
        try {
            setLoading(true);
            const endpoint = token ? `/api/Order/number/${orderNumber}` : `/api/Order/guest/number/${orderNumber}`;
            const response = await axios.get(`${backendUrl}${endpoint}`, {
                headers: buildAuthHeaders()
            });
            if (response.data.statuscode === 200) {
                setOrderData(response.data.responseBody.data);
            } else {
                toast.error("Failed to load order details");
                navigate('/orders');
            }
        } catch (error) {
            console.error("Error fetching order:", error);
            toast.error("Error loading order details");
            navigate('/orders');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if ((token || guestToken) && orderNumber) {
            fetchOrderDetails();
        }
    }, [token, guestToken, orderNumber]);

    const handlePayment = async () => {
        setProcessingPayment(true);
        setIsExpiredError(false);
        try {
            const paymentData = {
                orderNumber: orderNumber,
                currency: "EGP",
                notes: paymentNotes || null
            };

            const paymentResponse = await axios.post(
                `${backendUrl}/api/payment/checkout`,
                paymentData,
                {
                    headers: {
                        ...buildAuthHeaders(),
                    },
                }
            );

            if (paymentResponse.data.statuscode === 200 || paymentResponse.data.success) {
                const pData = paymentResponse.data.responseBody?.data ?? paymentResponse.data.data;

                if (pData?.isRedirectRequired && pData?.redirectUrl) {
                    toast.success("Redirecting to payment gateway...");

                    localStorage.setItem('pendingOrderNumber', orderNumber);
                    localStorage.setItem('paymentRedirectTime', Date.now().toString());

                    const returnUrl = `${window.location.origin}/orders`;
                    const separator = pData.redirectUrl.includes('?') ? '&' : '?';
                    const redirectUrlWithReturn = `${pData.redirectUrl}${separator}return_url=${encodeURIComponent(returnUrl)}`;

                    window.location.href = redirectUrlWithReturn;
                } else {
                    toast.success("Payment processed successfully!");
                    navigate('/orders');
                }
            } else {
                toast.error(paymentResponse.data.responseBody?.message || paymentResponse.data?.message || "Payment failed");
            }
        } catch (error) {
            console.error("Error processing payment:", error);

            let errorMessage = "Failed to process payment";
            const errData = error.response?.data;
            if (errData) {
                if (typeof errData === 'string') errorMessage = errData;
                else if (typeof errData === 'object') {
                    if (errData.responseBody?.message) errorMessage = errData.responseBody.message;
                    else if (errData.message) errorMessage = errData.message;
                    else if (errData.error) errorMessage = errData.error;
                    else if (errData.errors) errorMessage = JSON.stringify(errData.errors);
                }
            }

            const lowerMsg = String(errorMessage).toLowerCase();
            if (
                error.response?.status === 400 &&
                (lowerMsg.includes("payment time is over") || lowerMsg.includes("order expired") || lowerMsg.includes("expired"))
            ) {
                setIsExpiredError(true);
                toast.error("Payment time is over. Please create a new order.");
            } else {
                toast.error(errorMessage);
            }
        } finally {
            setProcessingPayment(false);
        }
    };

    // Handle Cancel Order
    const handleCancelOrder = async () => {
        if (!window.confirm('Are you sure you want to cancel this order?')) return;

        // Use numeric id only – orderNumber is a string and not valid as a path segment for status update
        const orderId = orderData?.id;
        if (!orderId) {
            toast.error("Cannot cancel: order ID not found.");
            return;
        }

        setProcessingPayment(true);
        try {
            const response = await axios.put(
                `${backendUrl}/api/Order/${orderId}/status?status=5`,
                {},
                { headers: buildAuthHeaders() }
            );

            if (response.data?.success || response.status === 200) {
                toast.success(response.data?.message || 'Order cancelled successfully');
                navigate('/orders');
            } else {
                toast.error(response.data?.message || 'Failed to cancel order');
            }
        } catch (error) {
            console.error('Error cancelling order:', error);
            const errorMessage = error.response?.data?.message || error.response?.data?.error || 'Error cancelling order';
            toast.error(`Failed: ${errorMessage}`);
        } finally {
            setProcessingPayment(false);
        }
    };

    if (!token && !guestToken) return null;

    if (loading) {
        return (
            <div className="flex justify-center items-center min-h-[60vh]">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-gray-900"></div>
            </div>
        );
    }

    return (
        <div className='border-t border-[var(--border)] pt-16 mt-[80px] mb-5 px-4 sm:px-[5vw] md:px-[7vw] lg:px-[9vw] text-[var(--text)]'>
            <div className='text-2xl mb-8'>
                <Title text1={'COMPLETE'} text2={'PAYMENT'} />
            </div>

            <div className="flex flex-col md:flex-row gap-8">
                {/* Order Summary */}
                <div className="w-full md:w-1/2">
                    <div className="bg-[var(--surface)] border border-[var(--border)] p-6 rounded-2xl shadow-sm text-[var(--text)]">
                        <h3 className="text-xl font-bold mb-4 text-[var(--text)]">Order Summary</h3>
                        <div className="space-y-3 text-sm">
                            <div className="flex justify-between border-b border-[var(--border)] pb-2.5">
                                <span className="text-[var(--text-muted)]">Order Number</span>
                                <span className="font-semibold text-[var(--text)]">#{orderData?.orderNumber}</span>
                            </div>
                            <div className="flex justify-between border-b border-[var(--border)] pb-2.5">
                                <span className="text-[var(--text-muted)]">Date</span>
                                <span className="font-semibold text-[var(--text)]">
                                    {orderData?.createdAt
                                        ? new Date(orderData.createdAt).toLocaleDateString()
                                        : '—'}
                                </span>
                            </div>
                            <div className="flex justify-between border-b border-[var(--border)] pb-2.5">
                                <span className="text-[var(--text-muted)]">Items</span>
                                <span className="font-semibold text-[var(--text)]">{orderData?.items?.length || 0} items</span>
                            </div>
                            <div className="flex justify-between pt-2 text-lg font-black text-[var(--text)]">
                                <span>Total Amount</span>
                                <span>{currency}{orderData?.total}</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Payment Action */}
                <div className="w-full md:w-1/2">
                    <div className="bg-[var(--surface)] border border-[var(--border)] p-6 rounded-2xl shadow-sm text-[var(--text)]">
                        <h3 className="text-xl font-bold mb-2 text-[var(--text)]">Complete Payment</h3>
                        <p className="text-xs text-[var(--text-muted)] mb-5">
                            You will be redirected to Paymob Unified Checkout where you can choose Card or Mobile Wallet.
                        </p>

                        {isExpiredError && (
                            <div className="mb-5 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-sm">
                                <p className="font-bold">Payment time is over</p>
                                <p className="text-xs mt-1">
                                    This order has expired because the payment window closed. Please create a new order to continue.
                                </p>
                            </div>
                        )}

                        {/* Notes */}
                        <div className="mb-6">
                            <label className="block text-sm font-medium text-[var(--text)] mb-1">
                                Payment Notes (Optional)
                            </label>
                            <textarea
                                value={paymentNotes}
                                onChange={(e) => setPaymentNotes(e.target.value)}
                                className="border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] rounded-xl px-3 py-2.5 w-full text-sm focus:ring-2 focus:ring-[var(--brand)] outline-none"
                                placeholder="Add any notes here..."
                                rows="2"
                            />
                        </div>

                        <div className="flex flex-col gap-3">
                            <div className="flex gap-3">
                                <button
                                    onClick={() => navigate('/orders')}
                                    className="flex-1 px-4 py-3 border border-[var(--border)] rounded-xl text-[var(--text)] hover:bg-[var(--bg)] font-medium transition-colors"
                                    disabled={processingPayment}
                                >
                                    Back
                                </button>
                                {isExpiredError ? (
                                    <button
                                        onClick={() => navigate('/collection')}
                                        className="flex-1 px-4 py-3 rounded-xl text-white font-semibold bg-[var(--brand)] hover:opacity-90 transition-colors"
                                    >
                                        Create New Order
                                    </button>
                                ) : (
                                    <button
                                        onClick={handlePayment}
                                        disabled={processingPayment}
                                        className={`flex-1 px-4 py-3 rounded-xl text-white font-semibold transition-colors ${processingPayment
                                            ? 'bg-gray-400 cursor-not-allowed'
                                            : 'bg-[var(--brand)] hover:opacity-90'
                                            }`}
                                    >
                                        {processingPayment ? 'Processing...' : `Pay ${currency}${orderData?.total}`}
                                    </button>
                                )}
                            </div>

                            {/* Cancel Order Button */}
                            {(orderData?.status === 0 || orderData?.status === 'Pending Payment' || orderData?.canBeCancelled) && (
                                <button
                                    onClick={handleCancelOrder}
                                    disabled={processingPayment}
                                    className="w-full px-4 py-3 border border-red-500 text-red-500 rounded font-medium hover:bg-red-50 transition-colors mt-2"
                                >
                                    Cancel Order
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Payment;
