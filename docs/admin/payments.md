# Payments

## What it is
**Payments** integrates a payment processor (such as **Stripe**) into your Flixer server so you can monetize access through recurring subscriptions, one-time products, signup fees, paywalls, and tax collection.

## Prerequisites
- An active account with your payment provider (e.g., Stripe) with API keys and a webhook endpoint.

## How to set it up
1. Open **Admin → Payments → Payments**.
2. Select your **Payment Provider** and enter your **Publishable Key**, **Secret Key**, and **Webhook Signing Secret**.
3. Register the displayed Flixer webhook URL in your payment provider’s dashboard so checkout and renewal events are delivered back to Flixer.
4. Configure **Default Currency**, **Tax / VAT** behavior, **Paywall Rules**, and optional **Signup Fees**.
5. Test the full checkout flow using your provider’s **Test / Sandbox** keys before switching to live keys.
