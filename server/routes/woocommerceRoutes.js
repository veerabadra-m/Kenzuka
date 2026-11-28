import express from "express";
import mongoose from "mongoose";
import WooCommerce from "../services/woocommerce.js";
import Order from "../models/Order.js";

import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

const PAYMENT_PRODUCT_SKU = "KENZUKA-PAYMENT";

async function getOrCreatePaymentProduct() {
  const existing = await WooCommerce.get("products", {
    sku: PAYMENT_PRODUCT_SKU,
    per_page: 1,
  });

  if (existing.data.length > 0) {
    return existing.data[0];
  }

  const created = await WooCommerce.post("products", {
    name: "KENZUKA Order Payment",
    type: "simple",
    status: "publish",
    sku: PAYMENT_PRODUCT_SKU,
    regular_price: "1.00",
    virtual: true,
    downloadable: false,
    catalog_visibility: "hidden",
    tax_status: "none",
    manage_stock: false,
  });

  return created.data;
}

// Get products from WooCommerce
router.get("/products", async (req, res) => {
  try {
    const response = await WooCommerce.get("products", {
      per_page: 20,
      status: "publish",
    });

    res.status(200).json({
      success: true,
      count: response.data.length,
      products: response.data,
    });
  } catch (error) {
    console.error(
      "WooCommerce product fetch error:",
      error.response?.data || error.message
    );

    res.status(500).json({
      success: false,
      message: "Unable to fetch WooCommerce products.",
    });
  }
});

// Create or reuse the WooCommerce UPI payment link
router.post("/create-payment", protect, async (req, res) => {
  try {
    const { orderId } = req.body;

    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid KENZUKA order ID.",
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      user: req.user._id,
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "KENZUKA order not found.",
      });
    }

    if (order.paymentMethod !== "UPI") {
      return res.status(400).json({
        success: false,
        message: "This order is not a UPI order.",
      });
    }

    if (order.paymentStatus !== "Pending") {
      return res.status(400).json({
        success: false,
        message: "This order is not awaiting payment.",
      });
    }

    const amount = Number(order.totalPrice);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid order amount.",
      });
    }

    // Reuse the saved WooCommerce payment link.
    if (order.wooCommerceOrderId) {
      let paymentUrl = order.wooCommercePaymentUrl;

      if (!paymentUrl) {
        const existingResponse = await WooCommerce.get(
          `orders/${order.wooCommerceOrderId}`
        );

        paymentUrl = existingResponse.data.payment_url || "";

        if (paymentUrl) {
          order.wooCommercePaymentUrl = paymentUrl;
          await order.save();
        }
      }

      if (!paymentUrl) {
        return res.status(502).json({
          success: false,
          message: "The existing UPI payment link is unavailable. Please contact support.",
        });
      }

      return res.status(200).json({
        success: true,
        paymentUrl,
        wooCommerceOrderId: order.wooCommerceOrderId,
        amount,
        currency: "INR",
        reused: true,
      });
    }

    // WooCommerce requires a real product ID or SKU on order line items.
    const paymentProduct = await getOrCreatePaymentProduct();

    const response = await WooCommerce.post("orders", {
      status: "pending",
      currency: "INR",
      payment_method: "wc-upi",
      payment_method_title: "Pay with UPI QR Code",
      set_paid: false,
      customer_note: `KENZUKA order ${order.orderNumber}`,
      billing: {
        first_name: order.shippingAddress.fullName,
        address_1: order.shippingAddress.address,
        city: order.shippingAddress.city,
        postcode: order.shippingAddress.pincode,
        phone: order.shippingAddress.phone,
        email: req.user.email,
        country: "IN",
      },
      line_items: [
        {
          product_id: paymentProduct.id,
          quantity: 1,
          subtotal: amount.toFixed(2),
          total: amount.toFixed(2),
        },
      ],
    });

    const wooOrder = response.data;
    const paymentUrl = wooOrder.payment_url || "";

    // Save the WooCommerce order ID to prevent duplicate payment orders.
    order.wooCommerceOrderId = wooOrder.id;
    order.wooCommercePaymentUrl = paymentUrl;
    await order.save();

    if (!paymentUrl) {
      console.error("WooCommerce did not return a payment URL.", {
        wooOrderId: wooOrder.id,
        kenzukaOrder: order.orderNumber,
      });

      return res.status(502).json({
        success: false,
        message: "The payment order was created, but its payment link is unavailable. Please contact support.",
      });
    }

    return res.status(201).json({
      success: true,
      paymentUrl,
      wooCommerceOrderId: wooOrder.id,
      amount,
      currency: "INR",
      reused: false,
    });
  } catch (error) {
    console.error(
      "WooCommerce UPI order creation error:",
      error.response?.data || error.message
    );

    res.status(500).json({
      success: false,
      message: "Unable to create or retrieve the UPI payment link.",
    });
  }
});

export default router;
