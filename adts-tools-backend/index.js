import express from "express"
import dotenv from "dotenv"
import cors from "cors";
import { errorHandler } from "./src/config/error.js";
import { validationError } from "./src/validator/express-validation.js";
import logsRoute from "./src/routes/logsRoute.js";
import testReportRoute from "./src/routes/testReportRoutes.js";
import { connectDB } from './src/config/db.connection.js'
import morgan from "morgan";
import { startAutoDeleteCron } from "./src/fileCron/cronJob.js";
import os from "os"
import postDeployRoute from "./src/routes/postDeploy.route.js";

dotenv.config()

const app = express()

app.use(cors());
app.use(express.json());
app.use(cors({
    origin: ["http://localhost:5173", "http://localhost:5174"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({
    limit: "100mb"
}));

app.use(express.urlencoded({
    limit: "100mb",
    extended: true
}));

app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));
app.use('/uploads', express.static('uploads'));
app.use("/api/logs", logsRoute)
app.use('/api/testreport', testReportRoute)
app.use('/api/postDeploy', postDeployRoute)

app.use(validationError)
app.use(errorHandler)

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        cpuUsage: os.loadavg(),
        totalMemory: `${(os.totalmem) / 1024 / 1024} MB`,
        freeMemory: `${(os.freemem) / 1024 / 1024} MB`,
        timestamp: new Date().toLocaleString('en-IN'),
        uptime: `${Math.floor(process.uptime() / 86400)}d ${new Date((process.uptime() % 86400) * 1000)
            .toISOString()
            .slice(11, 19)}`
    });
});

const port = process.env.PORT;
async function startServer() {
    try {
        await connectDB();
        app.listen(port, () => {
            console.log(`Server running on port ${port}`);
        });

    } catch (error) {
        console.log("Server Startup Failed:", error);
        process.exit(1);
    }
}

startServer();
// startAutoDeleteCron();


