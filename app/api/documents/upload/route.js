import { handleUpload } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

const MAX_FILE_SIZE = 50 * 1024 * 1024;

export async function POST(request) {
  try {
    await requireAuth();

    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return NextResponse.json(
        { error: "Document storage is not configured. Set BLOB_READ_WRITE_TOKEN." },
        { status: 503 },
      );
    }

    const body = await request.json();
    const result = await handleUpload({
      request,
      body,
      onBeforeGenerateToken: async (pathname) => {
        if (
          !pathname.startsWith("documents/") ||
          pathname.includes("..") ||
          pathname.length > 200
        ) {
          throw new Error("Invalid document upload path.");
        }

        return {
          allowedContentTypes: ["*/*"],
          maximumSizeInBytes: MAX_FILE_SIZE,
          addRandomSuffix: true,
          validUntil: Date.now() + 15 * 60 * 1000,
        };
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error("Document upload token error:", error);

    if (error.message === "Unauthorized") {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 },
      );
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Invalid upload request" },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to prepare document upload" },
      { status: 500 },
    );
  }
}
