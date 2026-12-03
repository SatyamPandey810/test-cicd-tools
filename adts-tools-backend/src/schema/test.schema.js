import mongoose from "mongoose";
// import { mongoose } from "../config/db.connection.js";

// ========================= files model ====================================
const LogFileModel = new mongoose.Schema({
  isDeleted: {
    type: Boolean,
    default: false
  },
  isPinned: {
    type: Boolean,
    default: false
  },
  originalFileName: {
    type: String,
    required: true
  },
  rtoCode: String,
  trackName: String,
  fileName: { type: String, default: null },
  filePath: { type: String, default: null },
  fileUrl: { type: String, default: null },
  fileSize: Number,
  logGenerateDateTime: {
    type: String,
    index: true,
    sparse: true
  },
  buildVersion: {
    type: String,
    default: null
  },
  buildDate: {
    type: String,
    default: null
  },
  thumbnailPath: { type: String, default: null },
  thumbnailUrl: { type: String, default: null },
  testReportId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "test-report",
    default: null,
    index: true
  },
  testIssueReportId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "test-issue-report",
    default: null,
    index: true
  },
}, { timestamps: true });

// all 3 must match to be duplicate
// LogFileModel.index(
//   { logGenerateDateTime: 1, trackName: 1 },
//   { unique: true, sparse: true, name: "unique_log_track_appl" }
// );

export const logFileSchema = mongoose.model("log_files", LogFileModel);

// ======================== upload job model ================================
const UploadJobSchema = new mongoose.Schema({
  logFileId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "log_files",
    index: true
  },
  testReportId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "test-report",
    // default: null,
    index: true
  },
  jobId: { type: String, unique: true, required: true },
  totalFiles: Number,
  processed: { type: Number, default: 0 },
  successful: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  duplicates: { type: Number, default: 0 },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'partial', 'failed'],
    default: 'pending'
  },
  fileName: {
    type: String,
    required: true
  },
  fileType: String,
  filePath: { type: String, default: null },
  fileUrl: { type: String, default: null },
  uploadType: {
    type: String,
  },
  rtoCode: String,
  trackName: String,
  thumbnailPath: { type: String, default: null },
  thumbnailUrl: { type: String, default: null },
  videoDuration: { type: String, default: null },  
}, { timestamps: true });
export const uploadJob = mongoose.model('upload_jobs', UploadJobSchema);

// ===================================== Applicant model ==============================================
const ApplicantModel = new mongoose.Schema({
  applNo: { type: String, unique: true, required: true, index: true },
  logFileId: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "log_files",
    required: true
  }],
  name: String,
  rtoCode: String,
  cardHex: String,
  cardNumber: String,
  category: String, // MCWG, etc.
  testDate: String,
  cleaned_track_line: String,
  track_line: String,
  selfLine: String,
}, { timestamps: true });
// ApplicantModel.index(
//   { applNo: 1, logFileId: 1 },
//   { unique: false, name: "unique_appl_logfile" }
// );
export const applicantSchema = mongoose.model("applicant", ApplicantModel)

// ================================ Test model ===============================
const TestModel = new mongoose.Schema({

  applicantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'applicant',
    required: true,
    index: true
  },
  rfidTag: { type: String, index: true },
  trackName: {
    type: String,
    // required: true,
    index: true
  },
  testTime: { type: String, default: null },
  testType: String,      // "Two Wheeler", "Four Wheeler"
  isPass: Boolean,
  tsv: Boolean,
  stdDirection: Boolean,
  rollback: Boolean,
  forwardCount: Number,
  reverseCount: Number,
  kerbCount: Number,
  haltCount: Number,
  attemptedTest: Boolean,
  duration: Number,
  startTime: { type: String, default: null },
  endTime: String,
  image: String,
  rollbackInches: String,
  improperTest: Boolean,
  formationType: String,
  rawLogPath: String,
  processedAt: { type: Date, default: Date.now },
  rawLogExtract: mongoose.Schema.Types.Mixed,

  testAttemptNumber: { type: Number, default: 1 },
  totalTestAttempts: { type: Number, default: 1 },
}, { timestamps: true });
export const testSchema = mongoose.model("test_logs", TestModel)

// ========================================== Camera detection model ================================
const CameraDetectionModel = new mongoose.Schema({
  applicantId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'applicant',
    required: true,
    index: true
  },
  testId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'test_logs',
    index: true
  },

  trackName: {
    type: String,
  },
  camSource: {
    type: String,
    required: true,
    index: true
  },
  detections: String,
  totalDetections: Number,
  rejectedCount: Number,
  acceptedCount: Number,

}, { timestamps: true });
CameraDetectionModel.index({ applicantNo: 1, camSource: 1 });
export const cameraDetectionSchema = mongoose.model("camera_detection", CameraDetectionModel)

