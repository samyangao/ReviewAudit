import type { Metadata } from "next";
import SalesKit from "@/components/SalesKit";

export const metadata: Metadata = {
  title: "Sales kit",
  description:
    "Pricing, copy-paste sales messages, GCash acknowledgment receipts and a delivery checklist for selling ReviewAudit reputation teardowns.",
};

export default function SalesKitPage() {
  return <SalesKit />;
}
