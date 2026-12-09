/**
 * Types for react-native-razorpay 3.0.0, which ships JS only (its
 * `src/types.ts` is not exported from the package entry). Shapes copied from
 * node_modules/react-native-razorpay/src/types.ts and RazorpayCheckout.js.
 */
declare module "react-native-razorpay" {
  export type RazorpayCheckoutOptions = {
    key: string;
    amount: number | string;
    currency?: string;
    name?: string;
    description?: string;
    image?: string;
    order_id?: string;
    prefill?: { name?: string; email?: string; contact?: string };
    notes?: Record<string, string>;
    theme?: { color?: string; hide_topbar?: boolean };
    timeout?: number;
    readonly?: { email?: boolean; contact?: boolean; name?: boolean };
    retry?: { enabled?: boolean; max_count?: number };
  };

  export type PaymentSuccessData = {
    razorpay_payment_id: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  };

  /** Rejects with `{ code, description, … }` (PaymentErrorData); read it as `unknown`. */
  const RazorpayCheckout: {
    open(options: RazorpayCheckoutOptions): Promise<PaymentSuccessData>;
    onExternalWalletSelection(callback: (data: { external_wallet: string }) => void): void;
  };
  export default RazorpayCheckout;
}
