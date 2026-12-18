import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { Readable } from "node:stream";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/auth";
import Document from "@/models/Document";

export async function GET(_request, { params }) {
  try {
    await requireAuth();
    const { id } = await params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json(
        { error: "Document not found" },
        { status: 404 },
      );
    }

    await connectDB();
    const document = await Document.findById(id).lean();

    if (!document?.fileUrl) {
      if (document?.fileId) {
        const bucket = new mongoose.mongo.GridFSBucket(
          mongoose.connection.db,
          { bucketName: "documents" },
        );
        const file = await bucket
          .find({ _id: new mongoose.Types.ObjectId(document.fileId) })
          .next();

        if (!file) {
          return NextResponse.json(
            { error: "Document file not found" },
            { status: 404 },
          );
        }

        const filename = document.fileName || file.filename || "document";
        const fallbackFilename = filename
          .replace(/[^\x20-\x7E]/g, "_")
          .replace(/["\\]/g, "_");
        const headers = new Headers({
          "Content-Type": document.fileContentType ||
            file.metadata?.contentType ||
            "application/octet-stream",
          "Content-Disposition": `attachment; filename="${fallbackFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        });

        const downloadStream = bucket.openDownloadStream(file._id);
        return new Response(Readable.toWeb(downloadStream), { headers });
      }

      return NextResponse.json(
        { error: "Document file not found" },
        { status: 404 },
      );
    }

    const blob = await get(document.fileUrl, { access: "private" });

    if (!blob || blob.statusCode !== 200) {
      return NextResponse.json(
        { error: "Document file not found" },
        { status: 404 },
      );
    }

    const filename = document.fileName || "document";
    const fallbackFilename = filename
      .replace(/[^\x20-\x7E]/g, "_")
      .replace(/["\\]/g, "_");
    const headers = new Headers({
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${fallbackFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });

    return new Response(blob.stream, { headers });
  } catch (error) {
    console.error("Document file download error:", error);

    if (error.message === "Unauthorized") {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 },
      );
    }

    return NextResponse.json(
      { error: "Unable to download document" },
      { status: 500 },
    );
  }
}
