import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { supabaseEnabled } from "@/lib/supabase/config";
import { getShare } from "@/lib/userdata";
import { Gallery } from "./Gallery";

/** Every shared control in every state, for checking palettes, styles, dark mode and RTL. Admin only (open in demo mode). */
export default function DevUiPage() {
  return (
    <>
      <h1 className="font-display text-4xl">רכיבים</h1>
      <Suspense fallback={null}>
        <Gate />
      </Suspense>
    </>
  );
}

async function Gate() {
  await connection();
  if (supabaseEnabled && !(await getShare())?.is_admin) notFound();
  return <Gallery />;
}
