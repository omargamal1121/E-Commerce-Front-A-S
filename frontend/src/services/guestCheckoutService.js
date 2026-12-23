/**
 * guestCheckoutService.js
 *
 * Thin service layer for anonymous (guest) checkout API calls.
 */

import { getGuestToken, saveGuestToken } from "../utils/guestSession";

const backendUrl = import.meta.env.VITE_BACKEND_URL;

/**
 * Places a guest order.
 *
 * @param {Object} payload - Full order payload matching the API spec:
 *   customerName, phoneNumber, email, governorate, city, street,
 *   building, floor, apartment, state, postalCode, notes,
 *   items: [{ productId, productVariantId, quantity }]
 *
 * @returns {Promise<{ success: boolean, orderNumber: string|null, orderId: number|null, message: string }>}
 */
export async function placeGuestOrder(payload) {
  try {
    const guestToken = getGuestToken();
    const headers = { "Content-Type": "application/json" };
    if (guestToken) {
      headers["X-Guest-Token"] = guestToken;
    }

    const response = await fetch(`${backendUrl}/api/Order/guest`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    // Support both envelope shapes: data.data (new) and data.responseBody.data (legacy)
    const body = data?.data ?? data?.responseBody?.data ?? null;
    const success = data?.success ?? (response.status === 201);

    // If we get a guest token in the response, save it
    if (body?.guestToken) {
      saveGuestToken(body.guestToken);
    }

    if (success && body?.orderNumber) {
      return { success: true, orderNumber: body.orderNumber, orderId: body.orderId, guestToken: body.guestToken, message: data.message };
    }

    let errorMessage = data?.message || data?.responseBody?.message || "Failed to place guest order.";
    const detailedErrors = data?.responseBody?.errors?.messages;
    if (Array.isArray(detailedErrors) && detailedErrors.length > 0) {
      errorMessage = `${errorMessage} - Details: ${detailedErrors.join(", ")}`;
    }

    return {
      success: false,
      orderNumber: null,
      orderId: null,
      message: errorMessage,
    };
  } catch (error) {
    console.error("[guestCheckoutService] placeGuestOrder error:", error);
    return { success: false, orderNumber: null, orderId: null, message: "Network error. Please try again." };
  }
}

/**
 * Initiates or retries payment for an existing guest order using Paymob Unified Checkout.
 *
 * @param {string} orderNumber - The order number returned by placeGuestOrder.
 * @param {string} [notes]     - Optional payment notes.
 * @param {string} [currency]  - Optional 3-letter currency code (defaults to "EGP").
 *
 * @returns {Promise<{ success: boolean, isRedirectRequired?: boolean, isExpired?: boolean, redirectUrl: string|null, message: string }>}
 */
export async function initiateGuestPayment(orderNumber, notes = "", currency = "EGP") {
  try {
    const guestToken = getGuestToken();
    const headers = { "Content-Type": "application/json" };
    if (guestToken) {
      headers["X-Guest-Token"] = guestToken;
    }

    const requestBody = {
      orderNumber,
      currency: currency || "EGP",
      notes: notes || null,
    };

    console.log("[guestCheckoutService] initiateGuestPayment REQUEST →", {
      url: `${backendUrl}/api/payment/checkout`,
      body: requestBody,
    });

    const response = await fetch(`${backendUrl}/api/payment/checkout`, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody),
    });

    const data = await response.json();
    console.log("[guestCheckoutService] initiateGuestPayment RESPONSE ←", {
      httpStatus: response.status,
      data,
    });

    // Support both envelope shapes
    const body = data?.data ?? data?.responseBody?.data ?? null;
    const success = data?.success ?? response.ok;
    const msg = data?.message || data?.responseBody?.message || "";

    // If we get a guest token in the response, save it
    if (body?.guestToken) {
      saveGuestToken(body.guestToken);
    }

    if (success) {
      return {
        success: true,
        isRedirectRequired: Boolean(body?.isRedirectRequired),
        redirectUrl: (body?.isRedirectRequired && body?.redirectUrl) ? body.redirectUrl : null,
        message: msg || "Payment processed successfully.",
      };
    }

    const lowerMsg = msg.toLowerCase();
    const isExpired =
      response.status === 400 &&
      (lowerMsg.includes("payment time is over") || lowerMsg.includes("order expired") || lowerMsg.includes("expired"));

    return {
      success: false,
      isExpired,
      redirectUrl: null,
      message: msg || "Payment initiation failed.",
    };
  } catch (error) {
    console.error("[guestCheckoutService] initiateGuestPayment error:", error);
    return { success: false, isExpired: false, redirectUrl: null, message: "Network error. Please try again." };
  }
}

/**
 * Fetches order details by order number for guest users.
 * Uses the dedicated guest endpoint /api/Order/guest/number/{orderNumber}
 * for users who are not logged in.
 *
 * @param {string} orderNumber - The order number to fetch details for
 *
 * @returns {Promise<{ success: boolean, data: Object|null, message: string }>}
 */
export async function getGuestOrderByNumber(orderNumber) {
  try {
    const guestToken = getGuestToken();
    const headers = { "Content-Type": "application/json" };
    if (guestToken) {
      headers["X-Guest-Token"] = guestToken;
    }

    const response = await fetch(`${backendUrl}/api/Order/guest/number/${orderNumber}`, {
      method: "GET",
      headers,
    });

    const data = await response.json();

    // Support both envelope shapes: data.data (new) and data.responseBody.data (legacy)
    const body = data?.data ?? data?.responseBody?.data ?? null;
    const success = data?.success ?? response.ok;

    // If we get a guest token in the response, save it
    if (body?.guestToken) {
      saveGuestToken(body.guestToken);
    }

    if (success && body) {
      return { success: true, data: body, message: data.message };
    }

    return {
      success: false,
      data: null,
      message: data?.message || data?.responseBody?.message || "Failed to fetch guest order details.",
    };
  } catch (error) {
    console.error("[guestCheckoutService] getGuestOrderByNumber error:", error);
    return { success: false, data: null, message: "Network error. Please try again." };
  }
}
