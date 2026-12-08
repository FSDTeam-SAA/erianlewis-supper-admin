import { redirect } from "next/navigation";

// The audit log is now the super-admin Activity Log.
export default function Page() {
  redirect("/activity-log");
}
