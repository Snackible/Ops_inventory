import { notFound } from "next/navigation";
import BatchLabel from "@/components/BatchLabel";
import { getCurrentUser } from "@/lib/session";
import { getBatch } from "@/lib/batches";

export const dynamic = "force-dynamic";

// Standalone (no AppShell chrome) so the print has nothing but the label.

export default async function BatchLabelPage({ params }: { params: Promise<{ code: string }> }) {
  await getCurrentUser(); // any authenticated role can print a label
  const { code } = await params;
  const batch = await getBatch(code);
  if (!batch) notFound();

  return (
    <BatchLabel
      batchCode={batch.batch_code}
      productName={batch.product_name}
      flavourCode={batch.flavour_code}
      vendorCode={batch.vendor_code}
      arrivalDate={batch.arrival_date}
    />
  );
}
