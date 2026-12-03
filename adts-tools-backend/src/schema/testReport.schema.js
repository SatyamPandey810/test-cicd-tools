import mongoose from "mongoose";
// import { testReportConnection } from "../config/db.connection.js";
import { applicantSchema } from "./test.schema.js";

const testReport = new mongoose.Schema({
    logFileId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "log_files",
        index: true
    },

    rtoCode: {
        type: String,
        required: true
    },
    date: {
        type: String,
        required: true
    },
    lmvTest: Number,
    twTest: Number
}, { timestamps: true })
testReport.index({
    rtoCode: 1,
    date: 1
});
export const testReportSchema = mongoose.model("test-report", testReport)

const testIssueReport = new mongoose.Schema({
    testReportId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "test-report",
        index: true
    },
    files: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "log_files"
    }],
    applicant_no: {
        type: String,
        required: true,
        index: true,
        validate: {
            validator: async function (applicantNo) {
                if (!applicantNo) return false;
                // Use the applicant model from the other connection
                const exists = await applicantSchema.exists({ applNo: applicantNo });
                return !!exists;
            },
            message: 'Applicant with this applicant number does not exist'
        }
    },
    comments: [{
        text: String,
        createdAt: { type: Date, default: Date.now }
    }],

    formation_group: {
        group: {
            type: String,
            enum: ["TW", "LMV"],
            required: true
        },
        tracks: [{
            type: String
        }]
    },

    reason: String,
    result_affected: String,
    restest_no: String,
    vehicle_used: String,
    vehicle_color: String,
    action: {
        status: {
            type: String,
            enum: ["Pending", "Resolved", "Rejected"],
            default: "Pending"
        },
        reason: {
            type: String,
            trim: true,
            default: null
        },
        remarks: {
            type: String,
            trim: true,
            default: null
        },
        actionAt: {
            type: Date
        }
    }
}, { timestamps: true })


export const testIssueReportSchema = mongoose.model("test-issue-report", testIssueReport);
