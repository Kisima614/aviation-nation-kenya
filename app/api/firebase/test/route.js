import { NextResponse } from "next/server";
import { getDb } from "../../../../lib/firebase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();

    await db
      .collection("_system")
      .doc("connection_test")
      .get();

    return NextResponse.json({
      success: true,
      firebase: "connected"
    });

  } catch (error) {
    console.error("Firebase connection failed");

    return NextResponse.json(
      {
        success: false,
        firebase: "connection_failed"
      },
      { status: 500 }
    );
  }
}