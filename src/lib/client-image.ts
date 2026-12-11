"use client";

const COMPRESS_THRESHOLD_BYTES = 1_200_000; // 1.2 MB (keeps well under Vercel's 4.5 MB serverless cap)
const MAX_SERVERLESS_PDF_BYTES = 4_200_000; // 4.2 MB friendly pre-upload guard for PDFs
const MAX_DIMENSION_PX = 1800;

async function sha256Hex(file: File): Promise<string | null> {
  try {
    if (typeof crypto === "undefined" || !crypto.subtle) return null;
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export async function prepareReceiptUpload(file: File): Promise<{
  uploadFile: File;
  originalHash: string | null;
  wasCompressed: boolean;
}> {
  if (file.type === "application/pdf" && file.size > MAX_SERVERLESS_PDF_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `PDF is ${mb} MB (max 4.2 MB for serverless upload). Compress or split the PDF, or upload page screenshots.`
    );
  }

  const originalHash = await sha256Hex(file);

  const isCompressibleImage =
    (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp") &&
    file.size > COMPRESS_THRESHOLD_BYTES;

  if (!isCompressibleImage) {
    return { uploadFile: file, originalHash, wasCompressed: false };
  }

  try {
    const img = await loadImage(file);
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    const scale = longest > MAX_DIMENSION_PX ? MAX_DIMENSION_PX / longest : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { uploadFile: file, originalHash, wasCompressed: false };
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85)
    );
    if (!blob || blob.size >= file.size) {
      return { uploadFile: file, originalHash, wasCompressed: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, "");
    const compressed = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    return { uploadFile: compressed, originalHash, wasCompressed: true };
  } catch {
    return { uploadFile: file, originalHash, wasCompressed: false };
  }
}
