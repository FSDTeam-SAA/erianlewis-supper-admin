import ListingForm from "../../_components/ListingForm";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ListingForm mode="edit" listingId={id} />;
}
