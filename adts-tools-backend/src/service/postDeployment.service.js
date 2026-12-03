import { setLogger } from "../logger/logs.js";
import { postDeploymentSchema } from "../schema/postDeployment.schema.js";
const logger = new setLogger()


const MAX_DATE_HISTORY = 5;

// "22-02-2026" -> comparable Date object
function parseDate(dateStr) {
  const [day, month, year] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/**
 *
 * @param {Object} params
 * @param {string} params.rtoCode
 * @param {string} params.track
 * @param {string} params.date  - format "DD-MM-YYYY"
 * @param {string} params.key   - ex. "24"
 * @param {string} params.value - blob/local path
 * @param {number} [params.trackNo]
 */




const parseSelectedCells = (value) => {
  if (value === undefined || value === null || value === "") return [];

  let cells = value;

  if (typeof cells === "string") {
    try {
      cells = JSON.parse(cells);
    } catch {
      cells = [cells];
    }
  }

  return Array.isArray(cells) ? cells : [cells];
};
export async function addPostDeplymentService({
  rtoCode,
  track,
  date,
  selectedCells,
  key,
  files,
  trackNo,
}) {
  try {
    let doc = await postDeploymentSchema.findOne({ rtoCode, track });

    if (!doc) {
      doc = new postDeploymentSchema({
        rtoCode,
        track,
        trackNo: trackNo ?? 0,
        references: [],
      });
    }

    let entry = doc.references.find((r) => r.date === date);

    if (!entry) {
      doc.references.push({ date, images: new Map() });
      entry = doc.references[doc.references.length - 1];
    }

    const existingImages = entry.images.get(String(key)) || [];

    existingImages.push({
      url: files,
      selectedCells: parseSelectedCells(selectedCells),
    });

    entry.images.set(String(key), existingImages);

    if (doc.references.length > MAX_DATE_HISTORY) {
      doc.references.sort((a, b) => parseDate(b.date) - parseDate(a.date));
      doc.references = doc.references.slice(0, MAX_DATE_HISTORY);
    }

    await doc.save();
    return doc;
  } catch (error) {
    console.log(error);
  }
}

const formatSelectedCells = (selectedCells = []) => {
  return `[${selectedCells
    .map((cell) => {
      if (Array.isArray(cell)) {
        return `(${cell.join(",")})`;
      }

      return `(${String(cell)
        .replace(/[()]/g, "")
        .split(",")
        .map((v) => v.trim())
        .join(",")})`;
    })
    .join(", ")}]`;
};

export async function getPostDeploymentService({ rtoCode, track }) {
  try {
    const data = await postDeploymentSchema
      .findOne({ rtoCode, track })
      .lean();

    if (!data) return null;

    data.references = (data.references || []).map((reference) => ({
      ...reference,
      images: Object.fromEntries(
        Object.entries(reference.images || {}).map(([key, value]) => {
          // string path/url (current schema)
          if (typeof value === "string") return [key, value];

          // array of images
          if (Array.isArray(value)) {
            return [
              key,
              value.map((image) =>
                typeof image === "string"
                  ? image
                  : { ...image, selectedCells: formatSelectedCells(image.selectedCells) }
              ),
            ];
          }

          // single image object
          if (value && typeof value === "object") {
            return [
              key,
              { ...value, selectedCells: formatSelectedCells(value.selectedCells) },
            ];
          }

          return [key, value];
        })
      ),
    }));

    return data;
  } catch (error) {
    console.error("Error fetching post deployment:", error);
    throw error;
  }
}
export async function updatePostDeploymentService({ imageId, selectedCells }) {
  try {

    const docs = await postDeploymentSchema.find({});

    let targetDoc = null;
    let imageFound = false;

    for (const doc of docs) {
      for (const reference of doc.references) {
        if (!reference.images || reference.images.size === 0) continue;

        for (const [key, imagesArr] of reference.images.entries()) {
          const image = imagesArr.find(
            (img) => String(img._id) === String(imageId)
          );

          if (image) {
            image.selectedCells = Array.isArray(selectedCells)
              ? selectedCells
              : [selectedCells];

            reference.images.set(key, imagesArr);

            imageFound = true;
            targetDoc = doc;
            break;
          }
        }
        if (imageFound) break;
      }
      if (imageFound) break;
    }

    if (!imageFound || !targetDoc) {
      throw new Error("Image not found");
    }

    targetDoc.markModified("references");
    await targetDoc.save();

    return targetDoc;
  } catch (error) {
    logger.error(`[UPDATE] Error: ${error.message}`);
    throw error;
  }
}