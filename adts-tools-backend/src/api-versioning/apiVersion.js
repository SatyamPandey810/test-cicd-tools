export function logsResponseV1(result) {
    return {
        success: result.success,
        message: result.success
            ? "File upload successfully"
            : "Processing failed",

        data: [],
            

        error: result.error || undefined,
    };
}

export function logsResponseV2(result, jobId) {
    return {
        success: result.success,
        message: result.success
            ? "File upload successfully"
            : "Processing failed",
        data: result.data,
        error: result.error || undefined,
    };
}