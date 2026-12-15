import mongoose from "mongoose";

const paymentOrderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true },
    paymentSessionId: { type: String },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    subscriptionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "subscription", // was "Subscription"; the plan model is registered as "subscription"
      required: true,
    },
    amount: { type: Number, required: true },
    amountMinor: { type: Number },
    currency: { type: String },
    planDays: { type: Number },
    discountAmount: { type: Number, default: 0 },
    couponCode: { type: String },
    paymentId: { type: String },
    status: {
      type: String,
      enum: ["PENDING", "PROCESSING", "SUCCESS", "FAILED"],
      default: "PENDING",
    },
    activationToken: { type: String },
    activationStartedAt: { type: Date },
    activatedAt: { type: Date },
    paymentRecordId: { type: mongoose.Schema.Types.ObjectId, ref: "payments" },
    userSubscriptionId: { type: mongoose.Schema.Types.ObjectId },
    userPaymentTransactionId: { type: mongoose.Schema.Types.ObjectId },
  },
  {
    timestamps: true,
  },
);

// Check if model exists before creating to avoid overwrite error
const PaymentOrder =
  mongoose.models.PaymentOrder ||
  mongoose.model("PaymentOrder", paymentOrderSchema);

export default PaymentOrder;
