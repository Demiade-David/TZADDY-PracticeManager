import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import Document from "@/models/Document";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  try {
    await requireAuth();
    await connectDB();

    const documents = await Document.find()
      .populate("client", "name clientType")
      .populate("engagement", "name service status")
      .populate("filing", "taxType filingPeriod status")
      .populate("uploadedBy", "name email")
      .sort({ uploadedAt: -1 })
      .lean();

    return NextResponse.json(documents);
  } catch (error) {
    console.error("GET documents error:", error);

    if (error.message === "Unauthorized") {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    return NextResponse.json(
      { error: "Unable to load documents" },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const user = await requireAuth();
    await connectDB();

    const contentType = request.headers.get("content-type") || "";
    let body;
    let attachedFile = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      attachedFile = formData.get("file");

      body = {
        client: formData.get("client"),
        name: formData.get("name"),
        documentType: formData.get("documentType"),
        engagement: formData.get("engagement"),
        filing: formData.get("filing"),
        notes: formData.get("notes"),
      };
    } else {
      body = await request.json();
    }

    if (!body.client) {
      return NextResponse.json(
        { error: "Client is required" },
        { status: 400 }
      );
    }

    if (!body.name?.trim()) {
      return NextResponse.json(
        { error: "Document name is required" },
        { status: 400 }
      );
    }

    if (!body.documentType?.trim()) {
      return NextResponse.json(
        { error: "Document type is required" },
        { status: 400 }
      );
    }

    let fileId;
    let fileUrl;
    let fileName;
    let fileContentType;
    let fileSize;

    if (attachedFile && typeof attachedFile.arrayBuffer === "function") {
      if (attachedFile.size > 50 * 1024 * 1024) {
        return NextResponse.json(
          { error: "Please select a file smaller than 50 MB." },
          { status: 400 },
        );
      }

      const buffer = Buffer.from(await attachedFile.arrayBuffer());
      const bucket = new mongoose.mongo.GridFSBucket(
        mongoose.connection.db,
        { bucketName: "documents" },
      );

      fileName = attachedFile.name || "document";
      fileContentType = attachedFile.type || "application/octet-stream";
      fileSize = attachedFile.size;
      fileId = await new Promise((resolve, reject) => {
        const stream = bucket.openUploadStream(fileName, {
          contentType: fileContentType,
          metadata: {
            uploadedBy: user.userId,
            client: body.client,
          },
        });

        stream.on("error", reject);
        stream.on("finish", () => resolve(stream.id));
        stream.end(buffer);
      });
    } else if (body.fileUrl?.trim() && body.fileName?.trim()) {
      fileUrl = body.fileUrl.trim();
      fileName = body.fileName.trim();
    } else {
      return NextResponse.json(
        { error: "An uploaded file is required" },
        { status: 400 },
      );
    }

    const document = await Document.create({
      client: body.client,
      name: body.name.trim(),
      documentType: body.documentType.trim(),
      engagement: body.engagement || undefined,
      filing: body.filing || undefined,
      fileUrl,
      fileName,
      fileId,
      fileContentType,
      fileSize,
      uploadedBy: user.userId,
      uploadedAt: new Date(),
      notes: body.notes?.trim() || "",
    });

    const populatedDocument =
      await Document.findById(document._id)
        .populate("client", "name clientType")
        .populate("engagement", "name service status")
        .populate("filing", "taxType filingPeriod status")
        .populate("uploadedBy", "name email")
        .lean();

    return NextResponse.json(
      populatedDocument,
      { status: 201 }
    );
  } catch (error) {
    console.error("POST document error:", error);

    if (error.message === "Unauthorized") {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    return NextResponse.json(
      { error: "Unable to create document" },
      { status: 500 }
    );
  }
}