import mongoose from "mongoose";


const imageEntrySchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    selectedCells: { type: mongoose.Schema.Types.Mixed, default: [] },
  },
  { _id: true }
);


const referenceEntrySchema = new mongoose.Schema(
  {
    date: { type: String, required: true },
    images: { type: Map, of: [imageEntrySchema], default: {} },

  },
  { _id: false }
);

const postDeployment = new mongoose.Schema(
  {
    trackNo: { type: Number, default: 0 },
    rtoCode: { type: String, required: true },
    track: { type: String, required: true },
    references: { type: [referenceEntrySchema], default: [] },
  },
  { timestamps: true }
);

// postDeploymentSchema.index({ rtoCode: 1, track: 1 }, { unique: true });


export const postDeploymentSchema = new mongoose.model("postdeployment", postDeployment)