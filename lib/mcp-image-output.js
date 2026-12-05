const sharp = require("sharp");

const MAX_MCP_IMAGE_BYTES = 512 * 1024;
const MAX_MCP_RESPONSE_BYTES = 900_000;
const MAX_INPUT_PIXELS = 16_777_216;
const MAX_INPUT_BASE64_CHARS = 3_500_000 - 8192;
const INPUT_OPTIONS = Object.freeze({ limitInputPixels: MAX_INPUT_PIXELS, sequentialRead: true, failOn: "warning" });

async function prepareMcpImage({ encoded, format }) {
  if (typeof encoded !== "string" || !encoded.length || encoded.length > MAX_INPUT_BASE64_CHARS
    || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)
    || !["png", "webp", "jpeg"].includes(format)) throw new Error("Invalid image result.");
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) throw new Error("Invalid image encoding.");
  const metadata = await sharp(bytes, INPUT_OPTIONS).metadata();
  if (metadata.format !== format || !metadata.width || !metadata.height
    || metadata.width * metadata.height > MAX_INPUT_PIXELS || (metadata.pages || 1) !== 1) {
    throw new Error("Unsupported image result.");
  }
  if (bytes.length <= MAX_MCP_IMAGE_BYTES) {
    // Reading headers alone does not detect a truncated PNG or WebP body.
    await sharp(bytes, INPUT_OPTIONS).stats();
    return { type: "image", mimeType: `image/${format}`, data: encoded };
  }
  // The provider can ignore output_format. Bound the actual MCP image, never
  // truncate base64 or request a second paid generation to reduce its size.
  for (const [maxDimension, quality] of [[null, 85], [null, 70], [1024, 75], [768, 65], [512, 55]]) {
    let pipeline = sharp(bytes, INPUT_OPTIONS).rotate();
    if (maxDimension) pipeline = pipeline.resize({ width: maxDimension, height: maxDimension, fit: "inside", withoutEnlargement: true });
    const output = await pipeline.webp({ quality, effort: 4 }).toBuffer();
    if (output.length <= MAX_MCP_IMAGE_BYTES) return { type: "image", mimeType: "image/webp", data: output.toString("base64") };
  }
  throw new Error("Image exceeds the MCP presentation limit.");
}

module.exports = { prepareMcpImage, MAX_MCP_IMAGE_BYTES, MAX_MCP_RESPONSE_BYTES, MAX_INPUT_PIXELS };
