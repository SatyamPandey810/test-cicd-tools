// scripts/migrate.js
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

await mongoose.connect(process.env.DATABASE_URL);

console.log("DB:", mongoose.connection.name);

// ==================== Safe Migration Helper ====================
async function runSafeFieldMigrations() {
  const db = mongoose.connection;

  // 1. camera_detections
  await db.collection("camera_detections").updateMany(
    { testId: { $exists: false } },
    { $set: { testId: null } }
  );

  // 2. applicants
  await db.collection("applicants").updateMany(
    { cleaned_track_line: { $exists: false } },
    { $set: { cleaned_track_line: null } }
  );
  await db.collection("applicants").updateMany(
    { track_line: { $exists: false } },
    { $set: { track_line: null } }
  );
  await db.collection("applicants").updateMany(
    { selfLine: { $exists: false } },
    { $set: { selfLine: null } }
  );

  // 3. test_logs
  await db.collection("test_logs").updateMany(
    { testAttemptNumber: { $exists: false } },
    { $set: { testAttemptNumber: 1 } }
  );
  await db.collection("test_logs").updateMany(
    { totalTestAttempts: { $exists: false } },
    { $set: { totalTestAttempts: 1 } }
  );

  await db.collection("log_files").updateMany(
    { isDeleted: { $exists: false } },
    { $set: { isDeleted: false } }
  );
  await db.collection("log_files").updateMany(
    { isPinned: { $exists: false } },
    { $set: { isPinned: false } }
  );
  await db.collection("log_files").updateMany(
    { testReportId: { $exists: false } },
    { $set: { testReportId: null } }
  );
  await db.collection("log_files").updateMany(
    { testIssueReportId: { $exists: false } },
    { $set: { testIssueReportId: null } }
  );

  await db.collection("upload_jobs").updateMany(
    { fileUrl: { $exists: false } },
    { $set: { fileUrl: null } }
  );
  await db.collection("upload_jobs").updateMany(
    { uploadType: { $exists: false } },
    { $set: { uploadType: null } }
  );
  await db.collection("upload_jobs").updateMany(
    { thumbnailPath: { $exists: false } },
    { $set: { thumbnailPath: null } }
  );
  await db.collection("upload_jobs").updateMany(
    { thumbnailUrl: { $exists: false } },
    { $set: { thumbnailUrl: null } }
  );
  await db.collection("upload_jobs").updateMany(
    { testReportId: { $exists: false } },
    { $set: { testReportId: null } }
  );

  // 6. test-reports
  await db.collection("test-reports").updateMany(
    { logFileId: { $exists: false } },
    { $set: { logFileId: null } }
  );

  // 7. test-issue-reports
  await db.collection("test-issue-reports").updateMany(
    { action: { $exists: false } },
    { $set: { action: { status: "Pending", reason: null, remarks: null } } }
  );

  console.log("Safe fields migration completed!");
}

// ==================== Custom migration: test-issue-reports comments ====================
async function migrateIssueComments() {
  const col = mongoose.connection.collection("test-issue-reports");

  const total = await col.countDocuments({});
  console.log(`test-issue-reports: total=${total}`);

  const cursor = col.find({
    $or: [
      { comments: { $type: "string" } },
      { files: { $exists: false } }
    ]
  });

  let migrated = 0;
  for await (const doc of cursor) {
    const update = {};

    if (typeof doc.comments === "string") {
      update.comments = doc.comments.trim().length > 0
        ? [{ text: doc.comments, createdAt: doc.createdAt || new Date() }]
        : [];
    }

    if (!doc.files) {
      update.files = [];
    }

    if (Object.keys(update).length > 0) {
      await col.updateOne({ _id: doc._id }, { $set: update });
      migrated++;
    }
  }

  console.log(`test-issue-reports: migrated=${migrated}`);
}

// Main execution
await runSafeFieldMigrations();
await migrateIssueComments();

await mongoose.disconnect();
console.log("Migration done safely!");