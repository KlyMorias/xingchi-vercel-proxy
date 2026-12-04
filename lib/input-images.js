"use strict";

const sharp = require("sharp");

const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_INPUT_IMAGE_BYTES = 32 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const MAX_INPUT_DIMENSION = 32_768;
const SUPPORTED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "heif", "tiff"]);
const SUPPORTED_MIME = /^image\/(?:png|jpe?g|webp|gif|avif|heic|heif|tiff?)$/i;

function invalid(message) {
  return Object.assign(new Error(message), { statusCode: 400, code: "invalid_input_image" });
}

function decodeOversizedImage(url, maxImageBytes) {
  if (!/^data:/i.test(url)) return null;
  const comma = url.indexOf(",");
  if (comma < 0) {
    if (url.length > maxImageBytes) throw invalid("Image data URL is invalid. Upload the image again.");
    return null;
  }
  const header = url.slice(5, comma).split(";");
  const encoded = url.slice(comma + 1);
  // Do not allocate a decoded copy for ordinary small images. Their original
  // format, metadata and exact bytes stay unchanged.
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
  const decodedBytes = Math.floor(encoded.length * 3 / 4) - padding;
  if (decodedBytes <= maxImageBytes) return null;
  if (!SUPPORTED_MIME.test(header[0]) || header.at(-1).toLowerCase() !== "base64") {
    throw invalid("Large images must use a supported base64 image data URL.");
  }
  if (decodedBytes > MAX_INPUT_IMAGE_BYTES) {
    throw invalid("An image exceeds the 32 MiB upload limit. Resize the image and retry.");
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1 ||
      (padding > 0 && encoded.length % 4 !== 0)) {
    throw invalid("Image base64 data is invalid. Upload the image again.");
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length !== decodedBytes || bytes.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
    throw invalid("Image base64 data is invalid. Upload the image again.");
  }
  return bytes;
}

async function shrinkImage(bytes, maxImageBytes) {
  try {
    const options = { limitInputPixels: MAX_INPUT_PIXELS, sequentialRead: true, failOn: "error" };
    const metadata = await sharp(bytes, options).metadata();
    if (!SUPPORTED_FORMATS.has(metadata.format) || !metadata.width || !metadata.height ||
        metadata.width > MAX_INPUT_DIMENSION || metadata.height > MAX_INPUT_DIMENSION ||
        metadata.width * metadata.height > MAX_INPUT_PIXELS) {
      throw invalid("Image format or dimensions are not supported. Resize the image and retry.");
    }
    if (metadata.pages > 1) {
      throw invalid("Large animated or multipage images cannot be resized safely. Upload a smaller image.");
    }

    const targetBytes = Math.floor(maxImageBytes * 0.95);
    let edge = Math.min(Math.max(metadata.width, metadata.height), 4096);
    // The bounded ladder keeps useful resolution while guaranteeing the
    // provider's per-image byte limit. Each image is processed sequentially.
    for (let attempt = 0; attempt < 10; attempt++) {
      const output = await sharp(bytes, options).rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: attempt === 0 ? 90 : 86, progressive: true })
        .toBuffer();
      if (output.length <= targetBytes) return `data:image/jpeg;base64,${output.toString("base64")}`;
      if (edge <= 64) break;
      const ratio = Math.min(0.8, Math.sqrt(targetBytes / output.length) * 0.9);
      edge = Math.max(64, Math.floor(edge * ratio));
    }
    throw invalid("Image could not fit the model's image limit. Upload a smaller image.");
  } catch (error) {
    if (error.code === "invalid_input_image") throw error;
    // Decoder diagnostics can contain untrusted metadata. Return a fixed
    // message, never raw decoder errors or any image contents.
    throw invalid("Image could not be decoded safely. Upload a valid image and retry.");
  }
}

async function normalizeInputImages(payload, { maxImageBytes = MAX_IMAGE_BYTES } = {}) {
  if (!Number.isSafeInteger(maxImageBytes) || maxImageBytes < 1024 || maxImageBytes > MAX_INPUT_IMAGE_BYTES) {
    throw new TypeError("maxImageBytes must be between 1024 and 33554432.");
  }
  if (!Array.isArray(payload?.input)) return { payload, normalizedImages: 0 };
  let input = payload.input;
  let normalizedImages = 0;
  const cache = new Map();
  for (let itemIndex = 0; itemIndex < input.length; itemIndex++) {
    const item = input[itemIndex];
    const field = Array.isArray(item?.content) ? "content"
      : ["function_call_output", "custom_tool_call_output"].includes(item?.type) && Array.isArray(item.output) ? "output" : null;
    if (!field) continue;
    let parts = item[field];
    for (let partIndex = 0; partIndex < parts.length; partIndex++) {
      const part = parts[partIndex];
      if (part?.type !== "input_image") continue;
      const url = typeof part.image_url === "string" ? part.image_url : part.image_url?.url;
      if (typeof url !== "string") continue;
      let replacement = cache.get(url);
      if (replacement === undefined) {
        const bytes = decodeOversizedImage(url, maxImageBytes);
        replacement = bytes ? await shrinkImage(bytes, maxImageBytes) : null;
        cache.set(url, replacement);
      }
      if (!replacement) continue;
      if (input === payload.input) input = input.slice();
      if (parts === item[field]) {
        parts = parts.slice();
        input[itemIndex] = { ...item, [field]: parts };
      }
      parts[partIndex] = { ...part, image_url: typeof part.image_url === "string"
        ? replacement : { ...part.image_url, url: replacement } };
      normalizedImages++;
    }
  }
  return { payload: normalizedImages ? { ...payload, input } : payload, normalizedImages };
}

module.exports = { normalizeInputImages, MAX_IMAGE_BYTES };
