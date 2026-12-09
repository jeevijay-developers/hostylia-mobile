/**
 * Accountant Fee plans (`/accountant/dashboard/fee-plans`, from Profile &
 * Settings; web /accountant/fee-plans, `fee_plans_view`): the property's fee
 * templates, read-only. Creating and editing stay on the web.
 */
import { FeePlansScreen } from "@/features/finance/screens/FeePlansScreen";

export default function AccountantFeePlansRoute() {
  return <FeePlansScreen />;
}
