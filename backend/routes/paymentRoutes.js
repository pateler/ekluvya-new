"use strict";
import express from "express";
import { userTransactions } from "../controllers/paymentController.js";
import { isAuth, isAuthOrUnauth } from "../services/authService.js";

const router = express.Router();

router.get("/payment/transactions", isAuth(), userTransactions);
router.get("/payment/transaction/user", isAuth(), userTransactions);

export default router;